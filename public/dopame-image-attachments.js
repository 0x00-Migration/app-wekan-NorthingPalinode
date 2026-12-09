import { mountFolderImport } from './dopame-folder-import.js'
import { currentBoardId, navigate, pagePath, sessionUser } from './dopame-wekan.js'

const rootId = 'dopame-image-attachments-dialog'
const formats = ['png', 'jpg', 'jpeg', 'gif', 'webp']
const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const pause = ms => new Promise(r => setTimeout(r, ms))

export async function validateImage(file) {
  const ext = file.name?.split('.').pop()?.toLowerCase()
  if (!formats.includes(ext) || !file.size || file.size > 32 * 1024 * 1024 ||
      file.name.lastIndexOf('.') <= 0 || /[\x00-\x1f\x7f/\\]/.test(file.name)) throw Error('Choose a PNG, JPEG, GIF or WebP up to 32 MiB.')
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const head = String.fromCharCode(...bytes)
  const ok = ext === 'png' ? head.startsWith('\x89PNG\r\n\x1a\n') :
    ext === 'gif' ? /^(GIF87a|GIF89a)/.test(head) :
    ext === 'webp' ? head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP' :
    bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (!ok || (file.type && file.type !== mime[ext])) throw Error('The file does not match its image format.')
}

// A fresh attachment ID, not an old same-named tile, is the upload receipt.
export function savedImage(rows, before, name) {
  const matches = rows.filter(r => r.name === name && r.id && !before.has(r.id))
  return matches.length === 1 ? matches[0] : null
}

function el(tag, name, attrs = {}) {
  const n = document.createElement(tag)
  if (name) n.textContent = name
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  return n
}
function dataFor(node) {
  try { return (globalThis.Blaze || globalThis.Package?.blaze?.Blaze)?.getData(node) } catch { return null }
}
function sameCard(data, board, card) {
  return data?._id === card && data.boardId === board && !data.linkedId && !data.archived && !data.deletedAt
}
function records(panel, cardId) {
  return [...panel.querySelectorAll('.attachment-gallery .open-preview')].filter(t => t.dataset.cardId === cardId)
    .map(tile => ({tile, id: tile.dataset.attachmentId, name: tile.closest('.attachment-item')?.querySelector('.attachment-details b')?.textContent.trim()}))
    .filter(r => r.id && r.name && formats.includes(r.name.split('.').pop().toLowerCase()))
}

export async function openImageAttachments(board, card, returnFocus) {
  if (document.getElementById(rootId)) return
  const owner = sessionUser()
  if (!owner || !sameCard(card, board._id, card._id) || currentBoardId() !== board._id) throw Error('Choose a signed-in local card on this board.')
  const path = pagePath(board, card._id)
  if (location.pathname !== path) await navigate(path)
  const dialog = el('dialog', null, { id: rootId, 'aria-labelledby': rootId + '-title' })
  dialog.style.cssText = 'width:min(32rem,90vw);max-height:80vh;overflow:auto;margin:auto;padding:1rem;border:1px solid #607080;border-radius:.5rem;background:#fff;color:#152434'
  const heading = el('h2', 'Image attachments: ' + card.title, { id: rootId + '-title' })
  const status = el('p', 'Opening this card…', { role: 'status', 'aria-live': 'polite' })
  const add = el('section', null, { 'aria-label': 'Add image attachment' })
  const file = el('input', null, { type:'file', accept:'image/png,image/jpeg,image/gif,image/webp', 'aria-label':'Choose image file' })
  const previews = el('section', null, { 'aria-label': 'Saved image attachments' })
  const close = el('button', 'Close image attachments', {type:'button'})
  let locked = false, closed = false, panel, gallery, uncertain = false
  close.onclick = () => { if (!locked) dialog.close() }
  dialog.oncancel = e => { if (locked) e.preventDefault() }
  dialog.onclose = () => { closed = true; dialog.remove(); if (returnFocus?.isConnected) returnFocus.focus() }
  add.append(el('h3', 'Add image attachment'), file)
  add.hidden = true
  dialog.append(heading, close, status, add, previews)
  document.body.append(dialog)
  dialog.showModal()
  function context() {
    if (closed || sessionUser() !== owner || currentBoardId() !== board._id || location.pathname !== path)
      throw Error('Card or account changed. Reopen image attachments.')
  }
  async function until(get, error, timeout = 9000) {
    const end = Date.now() + timeout
    do { context(); const result = get(); if (result) return result; await pause(120) } while (Date.now() < end)
    throw Error(error)
  }
  function rows() {
    context()
    if (!panel?.isConnected || !sameCard(dataFor(panel), board._id, card._id)) throw Error('Card changed. Reopen image attachments.')
    return records(panel, card._id)
  }
  function populate() {
    const list = rows()
    previews.replaceChildren(el('h3', 'Saved image attachments'))
    if (!list.length) previews.append(el('p', 'No saved images.'))
    for (const row of list) {
      const b = el('button', 'Preview ' + row.name, {type:'button'})
      b.onclick = () => {
        try {
          const live = rows().find(x => x.id === row.id)
          if (!live) throw Error('This attachment is no longer available.')
          // This is the upstream original-image viewer, never a local-file thumbnail.
          dialog.close()
          document.getElementById('dopame-card-inspector')?.close()
          live.tile.click()
        } catch (e) { status.textContent = e.message }
      }
      previews.append(b)
    }
  }
  function lock(value) {
    locked = value
    close.disabled = value
    for (const b of [...add.querySelectorAll('button,input'), ...previews.querySelectorAll('button')]) b.disabled = value
  }
  try {
    panel = await until(() => [...document.querySelectorAll('.js-card-details')].find(n => sameCard(dataFor(n), board._id, card._id)), 'WeKan did not open the chosen card.')
    const section = panel.querySelector('[data-card-section="attachments"]')
    if (!section) throw Error('Attachments are not shown on this board.')
    const toggle = section.querySelector('button[aria-expanded]')
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click()
    gallery = await until(() => section.querySelector('.attachment-gallery'), 'This board does not show an attachment gallery.')
    populate()
    if (!gallery.querySelector('.js-add-attachment')) { status.textContent = 'This card is read-only or uploads are disabled.'; return }
    add.hidden = false
    mountFolderImport(file, [['downloads','Downloads']], formats)
    status.textContent = 'Choose an image from Downloads or use the file picker.'
  } catch (e) { if (!closed) status.textContent = e.message; return }
  file.onchange = async () => {
    if (locked || uncertain || !file.files?.length) return
    const chosen = file.files[0]
    lock(true)
    try {
      await validateImage(chosen)
      const before = new Set(rows().map(r => r.id))
      if (!gallery.isConnected || !gallery.querySelector('.js-add-attachment')) throw Error('This card no longer permits attachments.')
      const transfer = new DataTransfer()
      transfer.items.add(chosen)
      // Identical upstream drop handler as a manually dragged file: checks board,
      // list, account and site policy. Do not write attachment records ourselves.
      uncertain = true
      panel.dispatchEvent(new DragEvent('drop', {bubbles:true, cancelable:true, dataTransfer:transfer}))
      status.textContent = 'Uploading ' + chosen.name + '…'
      await until(() => savedImage(rows(), before, chosen.name), 'No new matching image was confirmed. Inspect this card before retrying.', 40000)
      uncertain = false
      populate()
      status.textContent = 'Saved image attachment: ' + chosen.name + '. Choose Preview to open the stored image.'
      previews.querySelector('button')?.focus()
    } catch (e) { if (!closed) status.textContent = e.message }
    finally { lock(false); file.value = ''; if (uncertain) add.hidden = true }
  }
}
