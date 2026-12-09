import test from 'node:test'
import assert from 'node:assert/strict'
import { boardIsReady, waitForReceipt } from '../public/dopame-window-ready.js'

test('login screen, old board, hidden canvas, and detached canvas are not a destination', () => {
  const canvas = { isConnected: true, getClientRects: () => [1] }
  const state = { expected: 'work', route: 'work', sessionBoard: 'work', user: 'tester', loggingIn: false, canvas }
  assert.equal(boardIsReady(state), true)
  for (const partial of [{user:null}, {loggingIn:true}, {route:'other'}, {sessionBoard:'other'}, {canvas:null},
    {canvas:{...canvas, isConnected:false}}, {canvas:{...canvas, getClientRects:()=>[]}}]) {
    assert.equal(boardIsReady({...state, ...partial}), false)
  }
})
function trial(statuses, signal) {
  let position = 0, elapsed = 0
  return waitForReceipt('testtoken', signal, { timeoutMs: 8, intervalMs: 2,
    now: () => elapsed, pause: async ms => { elapsed += ms },
    request: async () => {
      const s = statuses[position++] ?? 404
      if (s instanceof Error) throw s
      return {status:s}
    } })
}
test('requires explicit receiver acknowledgement; 404 and temporary failure may recover', () =>
  trial([404, Error('offline'), 204]))
test('never reports success when acknowledgement times out', () =>
  assert.rejects(trial([404, 500]), /did not confirm/))
test('aborted requests are not reported as timeouts or success', () => {
  const controller = new AbortController()
  controller.abort(new Error('cancelled by caller'))
  return assert.rejects(trial([204], controller.signal), /cancelled by caller/)
})

import { filePage } from '../public/dopame-folder-import.js'
test('named attachment picker reaches the last matching file and filters oversized/non-image entries', () => {
  const entries = Array.from({length: 64}, (_, id) => ({kind:'file', size:1024, name:'proof-' + String(id).padStart(2, '0') + '.PNG'})).reverse()
  entries.push({kind:'folder', size:1, name:'x.png'}, {kind:'file', size:2**26, name:'large.png'},
    {kind:'file', size:2, name:'other.txt'})
  const allowed = ['png']
  assert.equal(filePage(entries, allowed).items.length, 60)
  const last = filePage(entries, allowed, 60)
  assert.equal(last.total, 64)
  assert.deepEqual(last.items.map(e => e.name), ['proof-60.PNG','proof-61.PNG','proof-62.PNG','proof-63.PNG'])
})
