import { restoreToolbar } from './dopame-focus.js'
import { openImageAttachments } from './dopame-image-attachments.js'
import {
  api, boardCards, boardPath, cardDetailsPath, currentBoardId, entityId, navigate,
  pagePath, readBoard, readCard, sessionUser, setDue, text
} from './dopame-wekan.js'

const dialogId = 'dopame-card-inspector'

export function normalizeCardEdits(fields) {
  const optional = (key, max) => fields[key]?.trim() ? text(fields[key], max) : ''
  const label = optional('label', 80)
  const title = optional('title', 200)
  const item = optional('item', 200)
  const comment = optional('comment', 4000)
  let due = optional('due', 40)
  if (Boolean(title) !== Boolean(item)) throw new Error('Enter both a checklist title and an item.')
  if (due) {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(due)
      || !Number.isFinite(Date.parse(due))) {
      throw new Error('Enter an ISO 8601 due date with a timezone, e.g. 2026-12-11T09:00:00+08:00.')
    }
    // Date.parse accepts out-of-range days and rolls into the next month.
    const day = new Date(due.slice(0, 10) + 'T00:00:00Z')
    if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== due.slice(0, 10)
      || due.slice(11, 13) === '24') {
      throw new Error('Enter a real calendar date and a time before 24:00.')
    }
    due = new Date(due).toISOString()
  }
  if (!label && !title && !comment && !due) throw new Error('Enter at least one change.')
  return { label, title, item, comment, due }
}

async function details(boardId, cardId, signal) {
  const [board, card] = await Promise.all([readBoard(boardId, signal), readCard(cardId, signal)])
  if (card.boardId !== boardId || card.linkedId) throw new Error('Choose an active, local card on this board.')
  const comments = await api(cardDetailsPath(boardId, cardId) + '/comments', { signal })
  return { board, card, comments }
}

const same = (a, b) => typeof a === 'string' && a.trim() === b

// This is the end-user UI. Reuse the authenticated WeKan client, not acde Actions.
export async function saveCardEdits(boardId, cardId, edits, signal, checkContext, afterWrite, services = {
  details, api, setDue
}) {
  const { board, card, comments } = await services.details(boardId, cardId, signal)
  if (card.boardId !== boardId || card.linkedId) throw new Error('Choose an active, local card on this board.')
  const base = cardDetailsPath(boardId, cardId)
  async function write(path, method, body) {
    checkContext()
    return services.api(path, { method, body, signal })
  }
  if (edits.label) {
    const existing = board.labels?.find(label => same(label.name, edits.label))
    const labelId = entityId(existing?._id || await write(boardPath(boardId) + '/labels', 'PUT',
      { label: { name: edits.label, color: 'blue' } }))
    if (!card.labelIds?.includes(labelId)) {
      await write(boardPath(boardId) + '/cards/labels', 'POST', { cardIds: [cardId], addLabelIds: [labelId] })
    }
    afterWrite('label')
  }
  if (edits.due) {
    if (edits.due !== card.dueAt) {
      checkContext()
      await services.setDue(card, edits.due, signal)
    }
    afterWrite('due')
  }
  if (edits.title) {
    if (!(card.checklists || []).some(checklist => same(checklist.title, edits.title)
        && checklist.items?.some(item => same(item.title, edits.item)))) {
      await write(base + '/checklists', 'POST', { title: edits.title, items: [edits.item] })
    }
    afterWrite('title', 'item')
  }
  if (edits.comment) {
    if (!comments.some(comment => (comment.userId === sessionUser() || comment.authorId === sessionUser())
        && same(comment.comment ?? comment.text, edits.comment))) {
      await write(base + '/comments', 'POST', { comment: edits.comment })
    }
    afterWrite('comment')
  }
  const result = await services.details(boardId, cardId, signal)
  const verified = (!edits.label || result.board.labels?.some(l => same(l.name, edits.label) && result.card.labelIds?.includes(l._id)))
    && (!edits.due || Date.parse(result.card.dueAt) === Date.parse(edits.due))
    && (!edits.title || result.card.checklists?.some(c => same(c.title, edits.title) && c.items?.some(i => same(i.title, edits.item))))
    && (!edits.comment || result.comments.some(c => same(c.comment ?? c.text, edits.comment)))
  if (!verified) throw new Error('WeKan did not confirm every change. Refresh and inspect this card before attempting another save.')
  return result
}

function element(tag, value, attrs = {}) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val)
  return node
}

export function openCardInspector(focusBack, boardId = currentBoardId(), imageMode = false) {
  const userId = sessionUser()
  if (!userId || !boardId || document.getElementById(dialogId)) return
  const dialog = element('dialog', undefined, { id: dialogId, 'aria-labelledby': dialogId + '-title' })
  dialog.style.cssText = 'width:min(34rem,90vw);max-height:85vh;overflow:auto;margin:auto;padding:1rem;border:1px solid #6c7b8d;border-radius:.5rem;background:#f8fafc;color:#152434;z-index:2147483647'
  const heading = element('h2', 'Card details', { id: dialogId + '-title' })
  const status = element('p', 'Loading cards…', { role: 'status', 'aria-live': 'polite' })
  const form = element('form')
  form.style.cssText = 'display:grid;gap:.5rem'
  const summary = element('section', undefined, { 'aria-label': 'Saved card details' })
  const controller = new AbortController()
  const { signal } = controller
  let busy = false
  let uncertain = false
  let loaded = false

  function checkContext() {
    signal.throwIfAborted()
    if (userId !== sessionUser() || currentBoardId() !== boardId) throw new Error('Reopen card details on the signed-in board.')
  }
  function button(title, fn) {
    const node = element('button', title, { type: 'button' })
    if (fn) node.addEventListener('click', fn)
    return node
  }
  function field(title, node) {
    const label = element('label', title)
    label.style.cssText = 'display:grid;gap:.15rem'
    label.append(node)
    form.append(label)
    return node
  }
  const select = field('Card', element('select', undefined, { required: '' }))
  select.append(element('option', 'Choose a card', { value: '' }))
  const fields = Object.fromEntries([
    ['label', 'Label name', 80], ['due', 'Due date (ISO 8601)', 40],
    ['title', 'Checklist title', 200], ['item', 'Checklist item', 200], ['comment', 'Comment', 4000]
  ].map(([key, name, max]) => [key, field(name, element(key === 'comment' ? 'textarea' : 'input',
    undefined, key === 'comment' ? { maxlength: max, rows: 2 } : { type: 'text', maxlength: max }))]))
  fields.due.placeholder = '2026-12-11T09:00:00+08:00'
  const save = button('Save card details')
  save.type = 'submit'
  const refresh = button('Refresh card details', () => { void readCurrent() })
  const open = button('Open card', () => {
    void run(async () => {
      const { board, card } = await details(boardId, select.value, signal)
      checkContext()
      const path = pagePath(board, card._id)
      dialog.close()
      await navigate(path)
    })
  })
  const images = button('Add or preview image attachments', () => { void startImages() })
  function startImages() {
    return run(async () => {
      const { board, card } = await details(boardId, select.value, signal)
      checkContext()
      await openImageAttachments(board, card, images)
    })
  }
  const close = button('Close card details', () => dialog.close())
  select.parentElement.after(images)
  form.append(save, refresh, open)
  dialog.append(heading, close, status, form, summary)
  dialog.addEventListener('close', () => {
    controller.abort()
    dialog.remove()
    restoreToolbar(focusBack)
  }, { once: true })
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault() })

  function controls() {
    select.disabled = !loaded || busy
    close.disabled = busy
    for (const node of Object.values(fields)) node.disabled = !select.value || busy
    images.disabled = open.disabled = refresh.disabled = !select.value || busy
    save.disabled = !select.value || busy || uncertain
  }
  function render({ board, card, comments }) {
    const labels = (board.labels || []).filter(l => card.labelIds?.includes(l._id)).map(l => l.name || l.color)
    const lists = (card.checklists || []).map(c => c.title + ': ' + (c.items || []).map(i => i.title).join(', '))
    const messages = comments.map(c => c.comment ?? c.text).filter(Boolean)
    summary.replaceChildren(element('h3', 'Saved card details'),
      element('p', card.title),
      ...[['Labels', labels], ['Due date', card.dueAt ? [card.dueAt] : []],
        ['Checklists', lists], ['Comments', messages]].map(([name, values]) => {
        const group = element('div')
        group.append(element('h4', name),
          ...(values.length ? values : ['None']).map(v => element('p', v)))
        return group
      }))
  }
  async function run(fn) {
    if (busy) return
    busy = true
    controls()
    try {
      checkContext()
      await fn()
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message + (uncertain ? ' Refresh and compare the saved details before retrying.' : '')
    } finally {
      busy = false
      controls()
    }
  }
  function readCurrent() {
    return run(async () => {
      const saved = await details(boardId, select.value, signal)
      checkContext()
      render(saved)
      uncertain = false
      status.textContent = 'Saved details loaded.'
    })
  }
  select.addEventListener('change', () => {
    for (const node of Object.values(fields)) node.value = ''
    uncertain = false
    summary.replaceChildren()
    if (select.value) void (imageMode ? startImages() : readCurrent())
    else { status.textContent = 'Choose a card.'; controls() }
  })
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (uncertain) return
    void run(async () => {
      const edits = normalizeCardEdits(Object.fromEntries(Object.entries(fields).map(([k, n]) => [k, n.value])))
      uncertain = true
      status.textContent = 'Saving changes…'
      const saved = await saveCardEdits(boardId, select.value, edits, signal, checkContext,
        (...keys) => keys.forEach(k => { fields[k].value = '' }))
      checkContext()
      render(saved)
      uncertain = false
      status.textContent = 'Changes saved and verified.'
    })
  })
  document.body.append(dialog)
  dialog.showModal()
  void run(async () => {
    const groups = await boardCards(boardId, signal)
    checkContext()
    for (const { list, cards } of groups) for (const card of cards) {
      if (!card.linkedId) select.append(element('option', card.title + ' — ' + list.title, { value: card._id }))
    }
    loaded = true
    status.textContent = select.options.length > 1 ? 'Choose a card.' : 'No active cards on this board.'
    const routeCard = location.pathname.split('/')[4]
    if (routeCard && [...select.options].some(o => o.value === routeCard)) select.value = routeCard
    select.focus()
  }).then(() => {
    if (!signal.aborted && select.value) void (imageMode ? startImages() : readCurrent())
  })
}
