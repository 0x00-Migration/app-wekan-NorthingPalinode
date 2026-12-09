import { boardIsReady } from './dopame-window-ready.js'
import { open } from 'acde:open'
import appWindow from 'acde:window'
import { installActions } from './dopame-actions.js'
import { openCardInspector } from './dopame-card-inspector.js'
import { openBoardTools } from './dopame-board-tools.js'
import { installSemantics } from './dopame-semantics.js'
import { exposeFolderImport } from './dopame-folder-import.js'
import { currentBoardId, navigate } from './dopame-wekan.js'

const starting = document.getElementById('wekan-launch-status')
function withoutReadyFlag(path) {
  const url = new URL(path, location.origin)
  url.searchParams.delete('dopame-ready')
  return url
}

function route(url) {
  return url.pathname + url.search + url.hash
}

let destination = route(withoutReadyFlag(location.href))
let actionsInstalled = Promise.resolve(false)

async function signalWindowReady(token, board) {
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(token || '') || !board) return
  try {
    if (!await actionsInstalled) return
    const until = Date.now() + 60000
    while (Date.now() < until) {
      const meteor = globalThis.Meteor || globalThis.Package?.meteor?.Meteor
      const session = globalThis.Session || globalThis.Package?.session?.Session
      const canvas = document.querySelector('.board-canvas')
      if (boardIsReady({ expected: board, route: currentBoardId(), sessionBoard: session?.get('currentBoard'),
        user: meteor?.userId?.(), loggingIn: meteor?.loggingIn?.(), canvas })) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 2500)
        try {
          const res = await fetch('/__dopame_window_ready?token=' + encodeURIComponent(token),
            { method: 'POST', cache: 'no-store', signal: controller.signal })
          if (res.status === 204) return
        } catch { /* The independent window's route may be in service takeover. */ }
        finally { clearTimeout(timer) }
      }
      await new Promise(resolve => setTimeout(resolve, 250))
    }
  } catch { /* The calling window reports an unconfirmed request on timeout. */ }
}

appWindow.on('request', async ({ kind, path, readyToken }) => {
  if (kind !== 'open-board' || typeof path !== 'string') return
  const target = withoutReadyFlag(path)
  if (target.origin !== location.origin || target.pathname === '/boot.html') return
  destination = route(target)
  const board = target.pathname.match(/^\/b\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]
  if (readyToken && board) {
    try { sessionStorage.setItem('dopame-board-open', JSON.stringify({ token: readyToken, board })) } catch {}
  }
  if (starting) return
  if (target.href !== withoutReadyFlag(location.href).href) await navigate(destination)
  if (readyToken && board) {
    await signalWindowReady(readyToken, board)
    try { sessionStorage.removeItem('dopame-board-open') } catch {}
  }
})

async function waitForDatabase() {
  const retry = document.getElementById('wekan-launch-retry')
  retry.hidden = true
  starting.textContent = 'Preparing the local board database…'
  const expires = Date.now() + 180000
  while (Date.now() < expires) {
    try {
      const response = await fetch('/__dopame_ready', { cache: 'no-store' })
      if (response.status === 204) {
        const target = new URL(destination, location.origin)
        target.searchParams.set('dopame-ready', '1')
        location.replace(target.href)
        return
      }
    } catch {
      // The private socket becomes available after the bundled service starts.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  starting.textContent = 'WeKan could not start. Retry or reopen the app.'
  retry.hidden = false
}

function openAnotherWindow() {
  return open('wekan', {
    kind: 'open-board',
    path: route(withoutReadyFlag(location.href))
  }, { newWindow: true }).catch(() => {
    const status = document.getElementById('dopame-board-status')
    if (status) status.textContent = 'Could not open another WeKan window.'
  })
}

function installBoardControls() {
  const styles = document.createElement('style')
  styles.textContent = `
    .list-header-add .open-list-composer {
      display: inline-flex; min-width: 36px; min-height: 32px;
      align-items: center; justify-content: center; position: relative; z-index: 1;
    }
    #dopame-new-window, #dopame-board-tools, #dopame-card-inspector-button, #dopame-image-button {
      color: inherit; font: inherit; border: 1px solid currentColor;
      border-radius: 4px; background: transparent; margin-inline: 4px;
      padding: 4px 9px; cursor: pointer; white-space: nowrap;
    }
    #dopame-new-window:focus-visible, #dopame-board-tools:focus-visible, #dopame-card-inspector-button:focus-visible, #dopame-image-button:focus-visible {
      outline: 2px solid currentColor; outline-offset: 1px;
    }
    #dopame-board-status { font-size: 12px; }
    #dopame-board-tools-dialog {
      position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center;
      background: #edf2f6; color: #17212a; line-height: 1.5; pointer-events: auto;
    }
    body:has(> #dopame-board-tools-dialog) > :not(#dopame-board-tools-dialog),
    body:has(> #dopame-board-tools-dialog) > :not(#dopame-board-tools-dialog) * {
      visibility: hidden !important; pointer-events: none !important;
    }
    #dopame-board-tools-dialog section {
      width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 40px);
      overflow: auto; box-sizing: border-box; padding: 24px; border-radius: 10px;
      background: #fff; border: 1px solid #cbd5df; box-shadow: 0 10px 35px #17212a1a;
    }
    #dopame-board-tools-dialog header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      position: static; padding: 0; background: transparent; color: inherit;
    }
    #dopame-board-tools-dialog h2 { margin: 0; color: inherit; }
    #dopame-board-tools-dialog nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 18px; }
    #dopame-board-tools-dialog button, #dopame-board-tools-dialog select,
    #dopame-board-tools-dialog input[type=number] {
      margin: 0 8px 8px 0; padding: 6px 10px; border: 1px solid #9baaba;
      border-radius: 5px; background: #fff; color: #17212a; font: inherit;
    }
    #dopame-board-tools-dialog button[aria-pressed=true] {
      background: #164562; color: #fff; border-color: #164562;
    }
    #dopame-board-tools-dialog button:focus-visible, #dopame-board-tools-dialog a:focus-visible,
    #dopame-board-tools-dialog input:focus-visible, #dopame-board-tools-dialog select:focus-visible {
      outline: 2px solid #176898; outline-offset: 2px;
    }
    #dopame-board-tools-dialog label { display: block; cursor: default; color: inherit; }
    #dopame-board-tools-dialog label select, #dopame-board-tools-dialog label input[type=number] { margin-left: 8px; }
    #dopame-board-tools-dialog input[type=checkbox] {
      appearance: auto; display: inline-block !important; position: static !important;
      width: 16px; min-width: 16px; height: 16px; min-height: 16px; padding: 0;
      margin: 0 8px 0 0; opacity: 1 !important; visibility: visible !important; vertical-align: middle;
    }
    #dopame-board-tools-dialog table { width: 100%; border-collapse: collapse; }
    #dopame-board-tools-dialog th, #dopame-board-tools-dialog td { text-align: left; padding: 7px; border-bottom: 1px solid #dce3ea; }
    #dopame-board-tools-dialog a { color: #164562; text-decoration: underline; }
    #dopame-confirm {
      position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center;
      background: #161c24bc; color: #17212a;
    }
    body:has(> #dopame-confirm) > :not(#dopame-confirm),
    body:has(> #dopame-confirm) > :not(#dopame-confirm) * { pointer-events: none !important; }
    #dopame-confirm, #dopame-confirm * { pointer-events: auto !important; }
    #dopame-confirm section {
      width: min(420px, calc(100vw - 32px)); padding: 20px; border-radius: 8px;
      background: white; box-shadow: 0 10px 30px #0005;
    }
    #dopame-confirm p { margin: 0 0 16px; }
    #dopame-confirm footer { display: flex; justify-content: flex-end; gap: 8px; }
    #dopame-confirm button { padding: 6px 12px; cursor: pointer; }
  `
  document.head.append(styles)
  function addBoardButtons() {
    const header = document.querySelector('.header-quick-access-end')
    if (!header) return
    const currentTools = document.getElementById('dopame-board-tools')
    if (currentTools) {
      currentTools.hidden = !currentBoardId()
      const inspector = document.getElementById('dopame-card-inspector-button')
      if (inspector) inspector.hidden = currentTools.hidden
      const images = document.getElementById('dopame-image-button')
      if (images) images.hidden = currentTools.hidden
      return
    }
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'dopame-new-window'
    button.textContent = 'New window'
    button.addEventListener('click', openAnotherWindow)

    const tools = document.createElement('button')
    tools.type = 'button'
    tools.id = 'dopame-board-tools'
    tools.textContent = 'Board tools'
    tools.hidden = !currentBoardId()
    tools.addEventListener('click', () => openBoardTools(tools))

    const status = document.createElement('span')
    status.id = 'dopame-board-status'
    status.setAttribute('role', 'status')
    const inspector = document.createElement('button')
    inspector.type = 'button'
    inspector.id = 'dopame-card-inspector-button'
    inspector.textContent = 'Card details'
    inspector.hidden = !currentBoardId()
    inspector.addEventListener('click', () => openCardInspector(inspector))
    const images = document.createElement('button')
    images.type = 'button'
    images.id = 'dopame-image-button'
    images.textContent = 'Image attachments'
    images.hidden = !currentBoardId()
    images.addEventListener('click', () => openCardInspector(images, currentBoardId(), true))
    header.prepend(tools, inspector, images, button, status)
  }
  let boardButtonsFrame
  const observer = new MutationObserver(() => {
    if (boardButtonsFrame !== undefined) return
    boardButtonsFrame = requestAnimationFrame(() => {
      boardButtonsFrame = undefined
      addBoardButtons()
    })
  })
  observer.observe(document.body, { childList: true, subtree: true })
  addBoardButtons()

  appWindow.setMenus([{
    id: 'board',
    label: 'Board',
    items: [{ id: 'duplicate-window', label: 'Open current page in another window', onSelect: openAnotherWindow }]
  }])
}

function confirmInPage(message) {
  if (document.getElementById('dopame-confirm')) return Promise.resolve(false)
  return new Promise((resolve) => {
    const previousFocus = document.activeElement
    const modal = document.createElement('div')
    modal.id = 'dopame-confirm'
    modal.innerHTML = '<section role="alertdialog" aria-modal="true" aria-labelledby="dopame-confirm-message"><p id="dopame-confirm-message"></p><footer><button type="button">Cancel</button><button type="button">Confirm</button></footer></section>'
    modal.querySelector('p').textContent = message
    const [cancel, confirm] = modal.querySelectorAll('button')
    function finish(result) {
      modal.remove()
      previousFocus?.focus()
      resolve(result)
    }
    cancel.addEventListener('click', () => finish(false))
    confirm.addEventListener('click', () => finish(true))
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(false)
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const next = document.activeElement === cancel ? confirm : cancel
        next.focus()
      }
    })
    document.body.append(modal)
    cancel.focus()
  })
}

if (starting) {
  document.getElementById('wekan-launch-retry').addEventListener('click', waitForDatabase)
  waitForDatabase()
} else {
  const address = new URL(location.href)
  if (address.searchParams.has('dopame-ready')) {
    address.searchParams.delete('dopame-ready')
    history.replaceState(null, '', address.href)
  }
  globalThis.dopameConfirm = confirmInPage
  installBoardControls()
  installSemantics()
  exposeFolderImport(
    () => document.querySelector('input.js-attach-file'),
    [['downloads', 'Downloads']], ['png', 'jpg', 'jpeg', 'gif', 'webp']
  )
  // Earlier desktop releases can still open WeKan without the action API.
  actionsInstalled = import('acde:actions').then(({ actions }) => {
    installActions(actions)
    return true
  }).catch(() => false)
  try {
    const saved = JSON.parse(sessionStorage.getItem('dopame-board-open') || 'null')
    if (saved) {
      sessionStorage.removeItem('dopame-board-open')
      signalWindowReady(saved.token, saved.board)
    }
  } catch {}
}
