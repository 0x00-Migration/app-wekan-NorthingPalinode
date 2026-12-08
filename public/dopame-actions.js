import { open } from 'acde:open'
import {
  api, boardCards, boardPath, cardDetailsPath, currentBoardId, entityId, listPath,
  moveCard, navigate, pagePath, readBoard, readCard, sessionUser, setDue, text, waitForAuth
} from './dopame-wekan.js'

function register(actions, name, handler) {
  actions.handle(name, async (args, call) => {
    try {
      call.signal?.throwIfAborted()
      return { ok: true, output: await handler(args, call.signal) }
    } catch (error) {
      return { error: { code: 'wekan_request_failed', message: error.message || 'WeKan could not complete the request.' } }
    }
  })
}

function summary(card) {
  return {
    cardId: card._id,
    boardId: card.boardId,
    listId: card.listId,
    title: card.title,
    dueAt: card.dueAt || '',
    labelIds: card.labelIds || []
  }
}

const maxAttachmentBytes = 256 * 1024
const maxAttachmentBase64Length = Math.ceil(maxAttachmentBytes / 3) * 4

function validateImage(filename, base64, mimeType) {
  const name = text(filename, 120)
  if (mimeType !== 'image/png' && mimeType !== 'image/jpeg') {
    throw new Error('Only PNG and JPEG attachments are supported by this action.')
  }
  const extension = mimeType === 'image/png' ? /\.png$/i : /\.jpe?g$/i
  if (/[/\\\x00-\x1f\x7f]/.test(name) || !extension.test(name)) {
    throw new Error('Use a filename with the matching .png, .jpg or .jpeg extension, without a directory.')
  }
  if (typeof base64 !== 'string' || !base64.length || base64.length > maxAttachmentBase64Length) {
    throw new Error('Provide a base64 image up to 256 KiB.')
  }
  let bytes
  try {
    bytes = atob(base64)
  } catch {
    throw new Error('Provide standard base64 without a data URL prefix.')
  }
  if (btoa(bytes) !== base64 || bytes.length > maxAttachmentBytes) {
    throw new Error('Provide standard base64 for an image up to 256 KiB.')
  }
  const matchesType = mimeType === 'image/png'
    ? bytes.startsWith('\x89PNG\r\n\x1a\n') && bytes.slice(12, 16) === 'IHDR'
    : bytes.startsWith('\xff\xd8\xff') && bytes.endsWith('\xff\xd9')
  if (!matchesType) throw new Error('The image bytes do not match the declared PNG or JPEG type.')
  return name
}

async function cardAttachments(card, signal) {
  const attachments = await api(boardPath(card.boardId) + '/attachments', { signal })
  return attachments.filter(file => file.cardId === card._id).map(file => ({
    attachmentId: file.attachmentId, name: file.attachmentName, type: file.attachmentType || ''
  }))
}

export function installActions(actions) {
  register(actions, 'list_wekan_boards', async (_, signal) => {
    const { userId } = await waitForAuth(signal)
    const rows = await api('users/' + entityId(userId) + '/boards', { signal })
    return { boards: rows.map(board => ({ boardId: board._id, title: board.title })) }
  })

  register(actions, 'create_wekan_board', async ({ title }, signal) => {
    title = text(title)
    const created = await api('boards', { method: 'POST', body: { title, permission: 'private' }, signal })
    return { boardId: created._id, swimlaneId: created.defaultSwimlaneId, title }
  })

  register(actions, 'read_wekan_board', async ({ boardId }, signal) => {
    const board = await readBoard(boardId, signal)
    const groups = await boardCards(boardId, signal)
    const lanes = await api(boardPath(boardId) + '/swimlanes', { signal })
    return {
      boardId,
      title: board.title,
      lists: groups.map(({ list, cards }) => ({
        listId: list._id, title: list.title,
        cards: cards.map(card => ({ cardId: card._id, title: card.title, labelIds: card.labelIds || [] }))
      })),
      swimlanes: lanes.map(lane => ({ swimlaneId: lane._id, title: lane.title })),
      labels: (board.labels || []).map(label => ({ labelId: label._id, name: label.name || '', color: label.color || '' }))
    }
  })

  register(actions, 'create_wekan_list', async ({ boardId, title, swimlaneId }, signal) => {
    title = text(title)
    if (swimlaneId) {
      entityId(swimlaneId)
      const lanes = await api(boardPath(boardId) + '/swimlanes', { signal })
      if (!lanes.some(lane => lane._id === swimlaneId)) throw new Error('Choose a swimlane on this board.')
    }
    const result = await api(boardPath(boardId) + '/lists', {
      method: 'POST', body: { title, swimlaneId }, signal
    })
    return { listId: result._id, title }
  })

  register(actions, 'create_wekan_card', async ({ boardId, listId, title }, signal) => {
    title = text(title)
    const list = await api(listPath(boardId, listId), { signal })
    if (list.deletedAt || list.linkedListId) throw new Error('Choose an active, local list on this board.')
    let swimlaneId = list.swimlaneId
    if (!swimlaneId) {
      const lanes = await api(boardPath(boardId) + '/swimlanes', { signal })
      if (lanes.length !== 1) throw new Error('Choose a list with a swimlane before creating the card.')
      swimlaneId = lanes[0]._id
    }
    const result = await api(listPath(boardId, listId) + '/cards', {
      method: 'POST', body: { title, swimlaneId }, signal
    })
    return summary(await readCard(result._id, signal))
  })

  register(actions, 'move_wekan_card', async ({ cardId, destinationListId }, signal) =>
    summary(await moveCard(cardId, destinationListId, signal)))

  register(actions, 'set_wekan_card_due_date', async ({ cardId, dueAt }, signal) => {
    const date = new Date(dueAt)
    if (typeof dueAt !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(dueAt) || !Number.isFinite(date.getTime())) {
      throw new Error('Use an ISO 8601 date and time with a timezone offset or Z.')
    }
    return summary(await setDue(await readCard(cardId, signal), date.toISOString(), signal))
  })

  register(actions, 'create_wekan_label', async ({ boardId, name, color }, signal) => {
    name = text(name, 80)
    await readBoard(boardId, signal)
    const labelId = await api(boardPath(boardId) + '/labels', {
      method: 'PUT', body: { label: { name, color } }, signal
    })
    return { labelId: entityId(labelId), name }
  })

  register(actions, 'label_wekan_card', async ({ cardId, labelId }, signal) => {
    const card = await readCard(cardId, signal)
    await api(boardPath(card.boardId) + '/cards/labels', {
      method: 'POST', body: { cardIds: [cardId], addLabelIds: [entityId(labelId)] }, signal
    })
    const updated = await readCard(cardId, signal)
    if (!updated.labelIds?.includes(labelId)) throw new Error('WeKan did not confirm the label.')
    return summary(updated)
  })

  register(actions, 'add_wekan_card_checklist', async ({ cardId, title, items }, signal) => {
    title = text(title)
    if (!Array.isArray(items) || items.length < 1 || items.length > 20) {
      throw new Error('Provide between 1 and 20 checklist items.')
    }
    const names = items.map(item => text(item))
    const card = await readCard(cardId, signal)
    const created = await api(cardDetailsPath(card.boardId, cardId) + '/checklists', {
      method: 'POST', body: { title, items: names }, signal
    })
    return { checklistId: created._id, title, itemCount: names.length }
  })

  register(actions, 'add_wekan_card_comment', async ({ cardId, comment }, signal) => {
    const card = await readCard(cardId, signal)
    const created = await api(cardDetailsPath(card.boardId, cardId) + '/comments', {
      method: 'POST', body: { comment: text(comment, 4000) }, signal
    })
    return { commentId: created._id }
  })

  register(actions, 'add_wekan_card_attachment', async ({ cardId, filename, base64, mimeType }, signal) => {
    const fileName = validateImage(filename, base64, mimeType)
    const card = await readCard(cardId, signal)
    const created = await api('attachment/upload', {
      method: 'POST',
      body: {
        cardId: card._id, boardId: card.boardId, listId: card.listId, swimlaneId: card.swimlaneId,
        fileName, fileType: mimeType, fileData: base64
      },
      signal
    })
    if (!created.success) throw new Error('WeKan could not save the attachment.')
    const attachmentId = entityId(created.attachmentId)
    const attachment = (await cardAttachments(card, signal)).find(file => file.attachmentId === attachmentId)
    if (!attachment) throw new Error('WeKan did not confirm the attachment. Refresh the card before retrying.')
    return attachment
  })

  register(actions, 'read_wekan_card', async ({ cardId }, signal) => {
    const card = await readCard(cardId, signal)
    const path = cardDetailsPath(card.boardId, cardId)
    const [comments, attachments] = await Promise.all([
      api(path + '/comments', { signal }),
      cardAttachments(card, signal)
    ])
    return {
      ...summary(card),
      checklists: (card.checklists || []).map(checklist => ({
        title: checklist.title,
        items: (checklist.items || []).map(item => ({ title: item.title, finished: Boolean(item.isFinished) }))
      })),
      comments: comments.map(comment => ({ commentId: comment._id, text: comment.comment || comment.text || '' })),
      attachments
    }
  })

  register(actions, 'open_wekan_board', async ({ boardId, newWindow }, signal) => {
    const board = await readBoard(boardId, signal)
    const path = pagePath(board)
    signal?.throwIfAborted()
    if (newWindow) {
      const readyToken = 'wk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
      await open('wekan', { kind: 'open-board', path, readyToken }, { newWindow: true })
      const deadline = Date.now() + 90000
      while (Date.now() < deadline) {
        signal?.throwIfAborted()
        try {
          const res = await fetch('/__dopame_window_ready?token=' + encodeURIComponent(readyToken), { cache: 'no-store', signal })
          if (res.status === 204) break
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 350))
      }
    } else {
      await navigate(path)
    }
    return { boardId, title: board.title }
  })

  register(actions, 'filter_wekan_board_by_label', async ({ boardId, labelId }, signal) => {
    const board = await readBoard(boardId, signal)
    const label = (board.labels || []).find(label => label._id === labelId)
    if (!label) throw new Error('Choose a label from this board.')
    const groups = await boardCards(boardId, signal)
    const matches = groups.flatMap(({ cards }) => cards.filter(card => card.labelIds?.includes(labelId)))
    signal?.throwIfAborted()
    if (currentBoardId() !== boardId) navigate(pagePath(board))
    const deadline = Date.now() + 12000
    while (currentBoardId() !== boardId || !document.querySelector('.board-canvas')) {
      signal?.throwIfAborted()
      if (Date.now() >= deadline) throw new Error('WeKan did not display the board in time.')
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (typeof globalThis.dopameApplyLabelFilter !== 'function') {
      throw new Error('The installed WeKan client did not expose its label filter.')
    }
    globalThis.dopameApplyLabelFilter(labelId)
    return {
      boardId, labelName: label.name || label.color || '',
      cards: matches.map(card => ({ cardId: card._id, title: card.title }))
    }
  })
}
