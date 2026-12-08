import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, openSync, readSync } from 'node:fs'
import { access, chmod, link, mkdir, mkdtemp, open, readFile, readlink, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const data = process.env.ACDE_APP_DATA
const sockets = process.env.ACDE_APP_SOCKETS
if (!data || !sockets || process.platform !== 'linux' || process.arch !== 'x64') {
  throw new Error('WeKan requires the Linux x86_64 Dopame runtime and its private app directories.')
}

const assets = fileURLToPath(new URL('../runtime-assets/', import.meta.url))
const digest = (await readFile(join(assets, 'wekan-linux-x64.sha256'), 'utf8')).trim()
if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid WeKan package identifier.')

const releases = join(data, 'releases')
const release = join(releases, digest)
const bundle = join(release, 'bundle')
const files = join(data, 'files')
const database = join(data, 'sqlite')
const state = join(data, 'ferret-state')
const runtime = join(data, '.runtime')
await mkdir(runtime, { recursive: true, mode: 0o700 })
const runtimeDirectory = await open(runtime)
// Keep Linux's Unix socket path short even if a development profile is nested.
const runtimeSocket = '/proc/' + process.pid + '/fd/' + runtimeDirectory.fd
const databaseSocket = join(runtimeSocket, 'db.sock')
const port = process.env.PORT || '3000'
const publicSocket = join(sockets, port + '.sock')
const ingressSocket = join(sockets, 'w.sock')
// Separate windows can use the same path inside distinct mount namespaces.
const ingressScope = await readlink('/proc/self/ns/mnt').catch(async () => {
  await mkdir(sockets, { recursive: true, mode: 0o700 })
  const { dev, ino } = await stat(sockets, { bigint: true })
  return `socket-directory:${dev}:${ino}`
})
const ingressKey = createHash('sha256').update(ingressScope).update(publicSocket).digest('hex')
const ingressLockPath = join(runtime, ingressKey + '.lock')
const webSocket = join(runtimeSocket, 'meteor.sock')
const bootPage = await readFile(new URL('./boot.html', import.meta.url))

let stopping = false
let extractor
let databaseChild
let appChild
let ingressLock
let serviceTask


function elfInterp(filePath) {
  try {
    const fd = openSync(filePath, 'r')
    try {
      const head = Buffer.alloc(64)
      if (readSync(fd, head, 0, 64, 0) < 64) return null
      if (head[0] !== 0x7f || head[1] !== 0x45 || head[2] !== 0x4c || head[3] !== 0x46) return null
      const phoff = Number(head.readBigUInt64LE(32))
      const phentsize = head.readUInt16LE(54)
      const phnum = head.readUInt16LE(56)
      const ph = Buffer.alloc(phentsize * phnum)
      readSync(fd, ph, 0, ph.length, phoff)
      for (let i = 0; i < phnum; i++) {
        const off = i * phentsize
        if (ph.readUInt32LE(off) === 3) {
          const foff = Number(ph.readBigUInt64LE(off + 8))
          const fsz = Number(ph.readBigUInt64LE(off + 32))
          if (!fsz || fsz > 4096) return null
          const interp = Buffer.alloc(fsz)
          readSync(fd, interp, 0, fsz, foff)
          return interp.toString('utf8').replace(/\0+$/, '')
        }
      }
    } finally {
      closeSync(fd)
    }
  } catch {}
  return null
}

function resolveElfCommand(binaryPath, extraLibDirs = []) {
  const wanted = elfInterp(binaryPath)
  if (!wanted || existsSync(wanted)) {
    return { command: binaryPath, prefixArgs: [], libraryDirs: extraLibDirs }
  }
  const loader = elfInterp(process.execPath)
  if (!loader || !existsSync(loader)) {
    return { command: binaryPath, prefixArgs: [], libraryDirs: extraLibDirs }
  }
  const nixDirs = [dirname(loader), '/run/current-system/sw/share/nix-ld/lib'].filter((dir) => existsSync(dir))
  const libraryDirs = [...extraLibDirs, ...nixDirs]
  return { command: loader, prefixArgs: ['--library-path', libraryDirs.join(':'), binaryPath], libraryDirs }
}

function tryLock(path) {
  const fd = openSync(path, 'a', 0o600)
  const result = spawnSync('flock', ['-n', '3'], { stdio: ['ignore', 'ignore', 'pipe', fd] })
  if (result.status === 0) return fd
  closeSync(fd)
  if (result.status !== 1) throw result.error || new Error('Could not lock the WeKan backend.')
}

function start(lock, program, args, options = {}) {
  // Check PPID after setting the signal in case the launcher died before setpriv ran.
  // Keep the lock open in the children until they exit, even after SIGKILL of the owner.
  const child = spawn('setpriv', [
    '--pdeathsig=KILL', '/bin/sh', '-c',
    'test "$PPID" = "$1" || exit 1; shift; exec "$@"',
    'wekan-child', String(process.pid), program, ...args
  ], { ...options, stdio: ['inherit', 'inherit', 'inherit', lock] })
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code, signal) => resolve({ code, signal }))
  })
  return { process: child, done }
}

async function stopChild(child) {
  if (!child || child.process.exitCode !== null || child.process.signalCode) return
  child.process.kill('SIGTERM')
  const timeout = setTimeout(() => child.process.kill('SIGKILL'), 1700)
  try {
    await child.done.catch(() => {})
  } finally {
    clearTimeout(timeout)
  }
}

function shutdown() {
  stopping = true
  if (appChild) appChild.process.kill('SIGTERM')
  else if (databaseChild) databaseChild.process.kill('SIGTERM')
  else extractor?.process.kill('SIGTERM')
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)

async function unpack(lock) {
  const main = join(bundle, 'main.js')
  try {
    await access(main)
    return
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const temporary = await mkdtemp(join(releases, '.extract-'))
  try {
    extractor = start(lock, 'tar', ['-xzf', join(assets, 'wekan-linux-x64.tar.gz'), '--no-same-owner', '-C', temporary])
    const result = await extractor.done
    if (stopping) return
    if (result.code !== 0) throw new Error('WeKan release extraction failed.')
    try {
      await rename(temporary, release)
    } catch (error) {
      if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error
      await access(main)
    }
  } finally {
    extractor = undefined
    await rm(temporary, { recursive: true, force: true })
  }
}

function socketReady(path) {
  return new Promise((resolve) => {
    const socket = connect(path)
    socket.once('connect', () => {
      socket.end()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
    socket.setTimeout(1000, () => {
      socket.destroy()
      resolve(false)
    })
  })
}

const entryWaitMs = 12_000
const navigationWaitMs = 180_000
const databaseWaitMs = 45_000
const meteorWaitMs = 180_000

let ready = false
const clients = new Set()
const ingress = createServer(async (incoming, response) => {
  const url = new URL(incoming.url, 'http://acde.local')
  const { pathname } = url
  if (pathname === '/__dopame_ready') {
    const online = ready && !stopping && await socketReady(webSocket)
    response.writeHead(online ? 204 : 503, { 'Cache-Control': 'no-store' })
    return response.end()
  }
  if (pathname === '/__dopame_window_ready') {
    const token = url.searchParams.get('token') || ''
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(token)) {
      response.writeHead(400, { 'Cache-Control': 'no-store' })
      return response.end()
    }
    const marker = join(runtime, 'ready-' + token)
    if (incoming.method === 'POST') {
      await mkdir(runtime, { recursive: true, mode: 0o700 })
      await writeFile(marker, '1', { mode: 0o600 })
      response.writeHead(204, { 'Cache-Control': 'no-store' })
      return response.end()
    }
    if (incoming.method === 'GET') {
      const ok = await access(marker).then(() => true, () => false)
      if (ok) await rm(marker, { force: true }).catch(() => {})
      response.writeHead(ok ? 204 : 404, { 'Cache-Control': 'no-store' })
      return response.end()
    }
  }
  const handoff = url.searchParams.has('dopame-ready')
  if (incoming.method === 'GET' && (pathname === '/' || handoff)) {
    // A warm open can render directly, without restarting the window's backend
    // a second time on navigation away from the startup page.
    const deadline = Date.now() + (handoff ? navigationWaitMs : entryWaitMs)
    while (!ready && !stopping && !response.destroyed && Date.now() < deadline) await delay(100)
    if (response.destroyed) return
  }
  if (!ready) {
    const opensPage = incoming.method === 'GET' && !pathname.startsWith('/api/')
    response.writeHead(opensPage ? 200 : 503, {
      'Content-Type': opensPage ? 'text/html; charset=utf-8' : 'text/plain',
      'Cache-Control': 'no-store'
    })
    return response.end(opensPage ? bootPage : 'WeKan is starting.')
  }
  const upstream = request({ socketPath: webSocket, method: incoming.method, path: incoming.url, headers: incoming.headers }, (result) => {
    response.writeHead(result.statusCode, result.headers)
    result.on('error', () => response.destroy())
    result.pipe(response)
  })
  upstream.on('error', () => {
    if (!serviceTask) ready = false
    if (!response.headersSent) response.writeHead(502).end('WeKan is unavailable.')
    else response.destroy()
  })
  response.on('close', () => upstream.destroy())
  incoming.pipe(upstream)
})

ingress.on('connection', client => {
  clients.add(client)
  client.once('close', () => clients.delete(client))
})

ingress.on('upgrade', (incoming, client, head) => {
  if (!ready) return client.destroy()
  const upstream = connect(webSocket)
  upstream.on('error', () => client.destroy())
  client.on('error', () => upstream.destroy())
  client.once('close', () => upstream.destroy())
  upstream.once('close', () => client.destroy())
  upstream.once('connect', () => {
    const headers = []
    for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
      headers.push(incoming.rawHeaders[index] + ': ' + incoming.rawHeaders[index + 1])
    }
    upstream.write([incoming.method + ' ' + incoming.url + ' HTTP/' + incoming.httpVersion, ...headers, '', ''].join('\r\n'))
    if (head.length) upstream.write(head)
    client.pipe(upstream).pipe(client)
  })
})

async function listenIngress() {
  if (ingress.listening) ingress.close()
  await mkdir(sockets, { recursive: true, mode: 0o700 })
  await rm(ingressSocket, { force: true })
  await new Promise((resolve, reject) => {
    ingress.once('error', reject)
    ingress.listen({ path: ingressSocket }, () => {
      ingress.off('error', reject)
      resolve()
    })
  })
  await chmod(ingressSocket, 0o600)
}

async function startIngress() {
  try {
    if (ingressLock === undefined) {
      const lock = tryLock(ingressLockPath)
      if (lock === undefined) return
      ingressLock = lock
      await rm(publicSocket, { force: true })
      await listenIngress()
    }
    // The desktop may remove either the port path or its entire directory
    // when another window closes. Keep Meteor and existing clients running.
    try {
      await link(ingressSocket, publicSocket)
    } catch (error) {
      if (error.code === 'EEXIST') return
      if (error.code !== 'ENOENT') throw error
      await listenIngress()
      await link(ingressSocket, publicSocket)
    }
  } catch (error) {
    // A second removal can race the rebind. The next poll will restore it.
    if (!['ENOENT', 'EEXIST'].includes(error.code)) throw error
  }
}

async function waitForSocket(path, timeout, service) {
  const deadline = Date.now() + timeout
  while (!stopping) {
    if (await socketReady(path)) return
    if (Date.now() >= deadline) throw new Error(service + ' did not open its private socket.')
    await delay(100)
  }
}

async function startApp(lock) {
  await waitForSocket(databaseSocket, databaseWaitMs, 'FerretDB')
  if (stopping) return { name: 'launcher' }

  const nodeRuntime = join(bundle, 'node-runtime')
  const nodeLaunch = resolveElfCommand(join(bundle, 'node'), [nodeRuntime])
  const nodeLdPath = [...nodeLaunch.libraryDirs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
  const nodeArgs = nodeLaunch.prefixArgs.length
    ? ['--library-path', nodeLdPath, join(bundle, 'node'), join(bundle, 'main.js')]
    : [join(bundle, 'main.js')]
  appChild = start(lock, nodeLaunch.command, nodeArgs, {
    cwd: bundle,
    env: {
      ...process.env,
      LD_LIBRARY_PATH: nodeLdPath,
      NODE_ENV: 'production',
      PORT: port,
      UNIX_SOCKET_PATH: webSocket,
      UNIX_SOCKET_PERMISSIONS: '600',
      METEOR_PRINT_ON_LISTEN: '1',
      ROOT_URL: 'http://acde.local',
      MONGO_URL: `mongodb://${encodeURIComponent(databaseSocket)}/wekan?directConnection=true`,
      DEFAULT_METEOR_REACTIVITY_ORDER: 'polling',
      METEOR_REACTIVITY_ORDER: 'polling',
      WITH_API: 'true',
      WRITABLE_PATH: files
    }
  })
  // Observe startup and child exit together. A failed child must not wait out the timer.
  const exited = appChild.done.then((value) => ({ name: 'WeKan', ...value }))
  const startup = await Promise.race([exited, waitForSocket(webSocket, meteorWaitMs, 'Meteor')])
  if (startup) return startup
  if (stopping) return { name: 'launcher' }
  ready = true
  return exited
}

async function runService(lock) {
  try {
    await Promise.all([databaseSocket, webSocket].map(path => rm(path, { force: true })))
    await Promise.all([releases, join(files, 'attachments'), join(files, 'avatars'), database, state].map((path) => mkdir(path, { recursive: true, mode: 0o700 })))
    await unpack(lock)
    if (!stopping) {
      const dbLaunch = resolveElfCommand(join(bundle, 'ferretdb'))
      databaseChild = start(lock, dbLaunch.command, [
        ...dbLaunch.prefixArgs,
        '--handler=sqlite', '--listen-addr=', '--debug-addr=', '--listen-unix=' + databaseSocket,
        '--sqlite-url=' + pathToFileURL(database + '/').href, '--state-dir=' + state, '--log-level=error'
      ])
      const result = await Promise.race([
        databaseChild.done.then((value) => ({ name: 'FerretDB', ...value })),
        startApp(lock)
      ])
      if (!stopping) throw new Error(`${result.name} stopped while WeKan was open (${result.signal || result.code}).`)
    }
  } finally {
    ready = false
    await stopChild(appChild)
    await stopChild(databaseChild)
    closeSync(lock)
  }
}

let serviceError
try {
  while (!stopping && !serviceError) {
    await startIngress()
    if (!serviceTask) {
      const lock = tryLock(join(runtime, 'owner.lock'))
      if (lock !== undefined) {
        ready = false
        serviceTask = runService(lock).catch(error => { serviceError = error })
      } else {
        ready = await socketReady(webSocket)
      }
    }
    await delay(350)
  }
  if (serviceError) throw serviceError
} finally {
  shutdown()
  ready = false
  if (ingressLock !== undefined) {
    for (const client of clients) client.destroy()
    if (ingress.listening) await new Promise(resolve => ingress.close(resolve))
    await rm(publicSocket, { force: true })
    closeSync(ingressLock)
  }
  await serviceTask
  await runtimeDirectory.close()
}
