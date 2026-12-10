import { duplicateTitles } from './dopame-board-review.js'
import { restoreToolbar } from './dopame-focus.js'
import {
  boardCards, boardLists, currentBoardId, listCards, moveCard, navigate, pagePath,
  readBoard, readCard, sessionUser, setDue
} from './dopame-wekan.js'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const formatDate = value => dateFormat.format(new Date(value))
const modes = ['Card readiness', 'Shift due dates', 'Compare with checkpoint', 'Anonymous overview', 'Move card', 'Duplicate title review']

function element(tag, value, attributes = {}) {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  for (const [name, content] of Object.entries(attributes)) node.setAttribute(name, content)
  return node
}

function button(title, onClick) {
  const node = element('button', title, { type: 'button' })
  node.addEventListener('click', onClick)
  return node
}

function selectField(parent, title, options) {
  const label = element('label', title)
  const select = element('select')
  for (const [value, title] of options) select.append(element('option', title, { value }))
  label.append(select)
  parent.append(label)
  return select
}

function listOf(items) {
  const node = element('ul')
  for (const item of items) {
    const row = element('li')
    row.append(item)
    node.append(row)
  }
  return node
}

function changeWorkingDays(value, days) {
  const date = new Date(value)
  const direction = Math.sign(days)
  for (let remaining = Math.abs(days); remaining > 0;) {
    date.setDate(date.getDate() + direction)
    if (date.getDay() !== 0 && date.getDay() !== 6) remaining--
  }
  return date.toISOString()
}

function checkpointRows(groups) {
  return groups.flatMap(({ list, cards }) => cards.map(card => ({
    id: card._id,
    title: card.title,
    listId: list._id,
    list: list.title,
    swimlaneId: card.swimlaneId || '',
    due: card.dueAt || ''
  })))
}

function differences(previous, current) {
  const byId = new Map(previous.map(card => [card.id, card]))
  const changes = []
  for (const card of current) {
    const before = byId.get(card.id)
    if (!before) {
      changes.push({ card, note: 'Added to ' + card.list })
      continue
    }
    byId.delete(card.id)
    const notes = []
    if (before.listId !== card.listId) notes.push('Moved from ' + before.list + ' to ' + card.list)
    else if (before.swimlaneId !== card.swimlaneId) notes.push('Moved to a different swimlane')
    if (before.title !== card.title) notes.push('Renamed from ' + before.title)
    if (before.due !== card.due) {
      notes.push(Number.isFinite(Date.parse(card.due)) ? 'Due ' + formatDate(card.due) : 'Due date cleared')
    }
    if (notes.length) changes.push({ card, note: notes.join(' · ') })
  }
  for (const card of byId.values()) changes.push({ card, note: 'No longer active on board', absent: true })
  return changes
}

function missingFields(card) {
  const missing = []
  if (!card.assignees?.length) missing.push('assignee')
  if (!Number.isFinite(Date.parse(card.dueAt))) missing.push('due date')
  if (!card.labelIds?.length) missing.push('label')
  return missing
}

function liveDialog(focusBack) {
  const originalTitle = document.title
  let anonymized = false
  function showAnonymousTitle(anonymous) {
    if (anonymized === anonymous) return
    anonymized = anonymous
    document.title = anonymous ? 'WeKan · Anonymous overview' : originalTitle
  }
  const overlay = element('div', undefined, { id: 'dopame-board-tools-dialog' })
  const dialog = element('section', undefined, {
    role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dopame-tools-title'
  })
  const title = element('h2', 'Board tools', { id: 'dopame-tools-title' })
  const body = element('div')
  const status = element('p', '', { role: 'status', 'aria-live': 'polite' })
  const controller = new AbortController()
  const background = new Map()
  function muteBackground() {
    for (const node of document.body.children) {
      if (node === overlay || background.has(node)) continue
      background.set(node, node.hasAttribute('inert'))
      node.setAttribute('inert', '')
    }
  }
  function close() {
    controller.abort()
    showAnonymousTitle(false)
    observer.disconnect()
    overlay.remove()
    for (const [node, wasInert] of background) if (!wasInert) node.removeAttribute('inert')
    restoreToolbar(focusBack)
  }
  const observer = new MutationObserver(muteBackground)
  const dismiss = button('Close board tools', close)
  const header = element('header')
  header.append(title, dismiss)
  dialog.append(header, status, body)
  overlay.append(dialog)
  document.body.append(overlay)
  muteBackground()
  observer.observe(document.body, { childList: true })
  dismiss.focus()
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      const focusable = [...dialog.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)')]
        .filter(node => node.getClientRects().length)
      const target = event.shiftKey ? focusable.at(-1) : focusable[0]
      const boundary = event.shiftKey ? focusable[0] : focusable.at(-1)
      if (document.activeElement === boundary) {
        event.preventDefault()
        target?.focus()
      }
    }
  })
  return { body, status, close, signal: controller.signal, showAnonymousTitle }
}

export function openBoardTools(focusBack, boardId = currentBoardId()) {
  if (!boardId || document.getElementById('dopame-board-tools-dialog')) return
  const userId = sessionUser()
  const { body, status, close, signal, showAnonymousTitle } = liveDialog(focusBack)
  const toolbar = element('nav', undefined, { 'aria-label': 'Board tools' })
  const content = element('div')
  body.append(toolbar, content)
  let version = 0
  function checkContext() {
    signal.throwIfAborted()
    if (!userId || userId !== sessionUser() || currentBoardId() !== boardId) {
      throw new Error('Open this tool again from a signed-in board.')
    }
  }
  async function run(handler) {
    const attempt = ++version
    status.textContent = 'Loading board…'
    try {
      checkContext()
      await handler(() => attempt === version && !signal.aborted &&
        userId === sessionUser() && currentBoardId() === boardId)
    } catch (error) {
      if (!signal.aborted && attempt === version) status.textContent = error.message
    }
  }
  function link(board, card) {
    const path = pagePath(board, card._id || card.id)
    const anchor = element('a', card.title, { href: path })
    anchor.addEventListener('click', event => {
      event.preventDefault()
      close()
      navigate(path)
    })
    return anchor
  }
  function scopedList(container, groups) {
    return selectField(container, 'List', [
      ['', 'All active lists'], ...groups.map(({ list }) => [list._id, list.title])
    ])
  }
  const views = [
    async active => {
      const [board, groups] = await Promise.all([readBoard(boardId, signal), boardCards(boardId, signal)])
      if (!active()) return
      const choice = scopedList(content, groups)
      const results = element('div')
      content.append(results)
      function render() {
        const rows = groups.filter(({ list }) => !choice.value || list._id === choice.value)
          .flatMap(({ list, cards }) => cards.map(card => ({ list, card, missing: missingFields(card) })))
        const gaps = rows.filter(row => row.missing.length)
        status.textContent = (rows.length - gaps.length) + ' of ' + rows.length + ' cards have an assignee, due date and label.'
        results.replaceChildren(listOf(gaps.map(({ list, card, missing }) => {
          const row = element('span')
          row.append(link(board, card), ' · ' + list.title + ' · Missing: ' + missing.join(', '))
          return row
        })))
      }
      choice.addEventListener('change', render)
      render()
    },
    async active => {
      const groups = await boardCards(boardId, signal)
      if (!active()) return
      const list = selectField(content, 'List to reschedule', groups.map(({ list }) => [list._id, list.title]))
      const amountLabel = element('label', 'Working days to shift')
      const amount = element('input', undefined, { type: 'number', value: '1', min: '-30', max: '30', step: '1' })
      amountLabel.append(amount)
      const result = element('div')
      let busy = false
      let preview
      async function loadPreview() {
        if (busy || !active()) return
        const days = Number(amount.value)
        if (!list.value || !Number.isInteger(days) || days === 0 || Math.abs(days) > 30) {
          status.textContent = 'Choose a list and enter a whole number from −30 to 30, excluding zero.'
          return
        }
        const request = { listId: list.value, days }
        preview = request
        result.replaceChildren()
        status.textContent = 'Preparing due dates…'
        try {
          const rows = await listCards(boardId, request.listId, signal)
          if (!active() || preview !== request) return
          const candidates = rows.filter(card => Number.isFinite(Date.parse(card.dueAt)))
          if (candidates.length > 100) throw new Error('Choose a list with at most 100 dated cards.')
          if (!candidates.length) {
            status.textContent = 'There are no dated cards in this list.'
            return
          }
          const choices = candidates.map(card => {
            const next = changeWorkingDays(card.dueAt, days)
            const checkbox = element('input', undefined, { type: 'checkbox' })
            const label = element('label')
            label.append(checkbox, card.title + ' · ' + formatDate(card.dueAt) + ' → ' + formatDate(next))
            return { card, label, checkbox, next }
          })
          const apply = button('Apply checked due dates', async () => {
            if (busy || preview !== request || !active()) return
            const picked = choices.filter(choice => choice.checkbox.checked)
            if (!picked.length) {
              status.textContent = 'Choose at least one card.'
              return
            }
            busy = true
            apply.disabled = true
            list.disabled = true
            amount.disabled = true
            for (const choice of choices) choice.checkbox.disabled = true
            let saved = 0
            const skipped = []
            for (const { card, next } of picked) {
              if (signal.aborted || !active()) break
              try {
                const current = await readCard(card._id, signal)
                if (current.listId !== request.listId || current.dueAt !== card.dueAt || current.dueComplete || current.linkedId) {
                  skipped.push(card.title + ' · changed, complete, or linked')
                  continue
                }
                await setDue(current, next, signal)
                saved++
              } catch {
                skipped.push(card.title + ' · due date could not be confirmed')
              }
            }
            if (!signal.aborted && active()) {
              result.replaceChildren(listOf(skipped))
              status.textContent = saved + ' due dates updated. ' + skipped.length + ' skipped or unconfirmed.'
              list.disabled = false
              amount.disabled = false
            }
            busy = false
          })
          result.append(listOf(choices.map(choice => choice.label)), apply)
          status.textContent = 'Pick the cards to reschedule. The local time stays the same and weekends are skipped.'
        } catch (error) {
          if (!signal.aborted && active() && preview === request) status.textContent = error.message
        }
      }
      function invalidate() {
        preview = null
        result.replaceChildren()
        status.textContent = 'Preview the new dates before applying them.'
      }
      list.addEventListener('change', invalidate)
      amount.addEventListener('input', invalidate)
      content.append(amountLabel, button('Preview due dates', loadPreview), result)
      invalidate()
    },
    async active => {
      const [board, groups] = await Promise.all([readBoard(boardId, signal), boardCards(boardId, signal)])
      if (!active()) return
      const key = ['wekan', 'boardCheckpoint', '1', userId, boardId].join(':')
      const now = checkpointRows(groups)
      const saved = JSON.parse(localStorage.getItem(key) || 'null')
      content.append(element('p', 'Compare active cards against a checkpoint saved in this WeKan profile. The comparison tracks moves, titles and due dates.'))
      if (saved) {
        const changes = differences(saved.cards, now)
        status.textContent = changes.length + ' changed cards since ' + formatDate(saved.at) + '.'
        content.append(listOf(changes.map(({ card, note, absent }) => {
          const row = element('span')
          row.append(absent ? card.title : link(board, card), ' · ' + note)
          return row
        })))
      } else {
        status.textContent = 'No checkpoint saved for this board.'
      }
      const save = button(saved ? 'Replace checkpoint with current board' : 'Save board checkpoint', async () => {
        save.disabled = true
        try {
          const fresh = checkpointRows(await boardCards(boardId, signal))
          if (!active()) return
          localStorage.setItem(key, JSON.stringify({ at: new Date().toISOString(), cards: fresh }))
          content.replaceChildren()
          status.textContent = 'Board checkpoint saved.'
        } catch (error) {
          if (!signal.aborted && active()) status.textContent = error.message
        } finally {
          save.disabled = false
        }
      })
      content.append(save)
      if (saved) {
        content.append(button('Clear board checkpoint', () => {
          if (!active()) return
          localStorage.removeItem(key)
          content.replaceChildren()
          status.textContent = 'Board checkpoint cleared.'
        }))
      }
    },
    async active => {
      const groups = await boardCards(boardId, signal)
      if (!active()) return
      const table = element('table', undefined, { 'aria-label': 'Anonymous board activity' })
      const head = element('thead')
      const header = element('tr')
      for (const title of ['List', 'Active cards', 'Assigned', 'Dated', 'Labeled']) header.append(element('th', title, { scope: 'col' }))
      head.append(header)
      const rows = element('tbody')
      groups.forEach(({ cards }, index) => {
        const row = element('tr')
        row.append(element('th', 'List ' + (index + 1), { scope: 'row' }))
        const counts = [cards.length, cards.filter(card => card.assignees?.length).length,
          cards.filter(card => Number.isFinite(Date.parse(card.dueAt))).length,
          cards.filter(card => card.labelIds?.length).length]
        for (const count of counts) row.append(element('td', count))
        rows.append(row)
      })
      table.append(head, rows)
      content.append(table)
      status.textContent = 'This overview shows counts only. Board and card details are hidden while it is open.'
    },
    async active => {
      const groups = await boardCards(boardId, signal)
      if (!active()) return
      const from = scopedList(content, groups)
      const choices = selectField(content, 'Card to move', [])
      const to = selectField(content, 'Destination list', groups.map(({ list }) => [list._id, list.title]))
      function refresh() {
        choices.replaceChildren()
        for (const { list, cards } of groups) {
          if (from.value && list._id !== from.value) continue
          const group = element('optgroup', undefined, { label: list.title })
          for (const card of cards) group.append(element('option', card.title, { value: card._id }))
          if (group.childElementCount) choices.append(group)
        }
      }
      from.addEventListener('change', refresh)
      refresh()
      const apply = button('Move selected card', async () => {
        if (!choices.value || !to.value || !active()) return
        apply.disabled = true
        try {
          const card = await moveCard(choices.value, to.value, signal)
          if (!active()) return
          status.textContent = 'Card is now in ' + to.selectedOptions[0].textContent + ': ' + card.title
          const updated = await boardCards(boardId, signal)
          if (active()) {
            groups.splice(0, groups.length, ...updated)
            refresh()
          }
        } catch (error) {
          if (!signal.aborted && active()) status.textContent = error.message
        } finally {
          apply.disabled = false
        }
      })
      content.append(apply)
      status.textContent = 'Choose a card and its destination on this board.'
    },
    async active => {
      const board = await readBoard(boardId, signal)
      if (!active()) return
      const scope = selectField(content,'Duplicate scope',[['all','All duplicate titles'],['cross','Across different lists only']])
      const results = element('div')
      const refresh=button('Refresh duplicate review',()=>load())
      content.append(refresh,results)
      let snapshot=[], generation=0
      function render() {
        if (!active()) return
        results.replaceChildren()
        const sets=duplicateTitles(snapshot,boardId,scope.value==='cross')
        for (const [,items] of sets) {
          const section=element('section')
          section.append(element('h3',items[0].card.title+' — '+items.length+' cards'))
          const ul=element('ul')
          for(const {list,card} of items) {
            const li=element('li'), anchor=link(board,card)
            li.append(element('span',list.title+': '),anchor)
            ul.append(li)
          }
          section.append(ul); results.append(section)
        }
        const count=sets.reduce((n,[,items])=>n+items.length,0)
        status.textContent=sets.length+' duplicate title groups; '+count+' candidate cards. Read-only; no cards changed.'
        if (!sets.length) results.append(element('p','No duplicate titles for this scope.'))
      }
      async function load() {
        const ticket=++generation
        refresh.disabled=true;scope.disabled=true;results.replaceChildren();status.textContent='Reading active cards…'
        try {
          const lists=await boardLists(boardId,signal), next=[]
          for (const list of lists) {
            if(!active() || generation!==ticket) return
            if(list.linkedListId || (list.boardId && list.boardId!==boardId)) continue
            next.push({list,cards:await listCards(boardId,list._id,signal)})
          }
          if (!active() || generation!==ticket) return
          snapshot=next; render()
        } catch(error) {
          if(active() && generation===ticket){snapshot=[];results.replaceChildren();status.textContent='Review unavailable: '+error.message}
        } finally {if(active() && generation===ticket){refresh.disabled=false;scope.disabled=false}}
      }
      scope.addEventListener('change',render)
      await load()
    }
  ]
  for (const [index, title] of modes.entries()) {
    const choice = button(title, () => {
      for (const item of toolbar.children) item.setAttribute('aria-pressed', String(item === choice))
      showAnonymousTitle(title === 'Anonymous overview')
      content.replaceChildren()
      run(views[index])
    })
    choice.setAttribute('aria-pressed', 'false')
    toolbar.append(choice)
  }
  toolbar.firstElementChild.click()
}
