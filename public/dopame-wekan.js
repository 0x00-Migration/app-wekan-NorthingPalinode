const idPattern = /^[A-Za-z0-9_-]{1,80}$/

export function entityId(value) {
  if (typeof value !== 'string' || !idPattern.test(value)) {
    throw new Error('Use an ID returned by WeKan.')
  }
  return value
}

export function text(value, max = 200) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error('Enter a nonempty value of at most ' + max + ' characters.')
  }
  return value.trim()
}

export function sessionUser() {
  return globalThis.Meteor?.userId() || globalThis.localStorage?.getItem('Meteor.userId') || null
}

function storedToken() {
  return globalThis.Accounts?._storedLoginToken() || globalThis.localStorage?.getItem('Meteor.loginToken') || null
}

export async function waitForAuth(signal, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    signal?.throwIfAborted()
    const userId = sessionUser()
    const token = storedToken()
    const stillBooting = !globalThis.Meteor || globalThis.Meteor.loggingIn?.()
    if (userId && token && (!stillBooting || Date.now() > deadline - 5000)) {
      return { userId, token }
    }
    if (!stillBooting && (!userId || !token)) break
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  const userId = sessionUser()
  const token = storedToken()
  if (!userId || !token) throw new Error('Sign in to WeKan first.')
  return { userId, token }
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const { token } = await waitForAuth(signal)
  const headers = { Authorization: 'Bearer ' + token }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/' + path, {
    method,
    headers,
    signal,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    cache: 'no-store'
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    const detail = typeof result?.error === 'string' ? result.error.slice(0, 250) : ''
    throw new Error(response.status === 401 ? 'Sign in to WeKan again.' :
      'WeKan returned HTTP ' + response.status + (detail ? ': ' + detail : '.'))
  }
  return response.json()
}

export function boardPath(boardId) {
  return 'boards/' + entityId(boardId)
}

export function listPath(boardId, listId) {
  return boardPath(boardId) + '/lists/' + entityId(listId)
}

export function cardPath(card) {
  return listPath(card.boardId, card.listId) + '/cards/' + entityId(card._id)
}

export function cardDetailsPath(boardId, cardId) {
  return boardPath(boardId) + '/cards/' + entityId(cardId)
}

export function pagePath(board, cardId) {
  return '/b/' + entityId(board._id) + '/' + encodeURIComponent(board.slug || 'board') +
    (cardId ? '/' + entityId(cardId) : '')
}

export async function navigate(path) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    const router = globalThis.Package?.['ostrio:flow-router-extra']?.FlowRouter
    if (router?.go) {
      router.go(path)
      return
    }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  location.assign(path)
}

export function currentBoardId() {
  return location.pathname.match(/^\/b\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]
}

export async function readBoard(boardId, signal) {
  const path = boardPath(boardId)
  const board = await api(path, { signal })
  if (!board?._id || board.archived) throw new Error('Select an active WeKan board.')
  return board
}

export async function readCard(cardId, signal) {
  const card = await api('cards/' + entityId(cardId), { signal })
  if (!card?._id || card.archived || card.deletedAt) throw new Error('Select an active WeKan card.')
  return card
}

export async function boardLists(boardId, signal) {
  const lists = await api(boardPath(boardId) + '/lists', { signal })
  return lists.filter(list => !list.archived && !list.deletedAt)
}

export async function listCards(boardId, listId, signal) {
  const cards = await api(listPath(boardId, listId) + '/cards', { signal })
  return cards.filter(card => !card.archived && !card.deletedAt).map(card => ({ ...card, listId }))
}

export async function boardCards(boardId, signal) {
  const lists = await boardLists(boardId, signal)
  const groups = []
  for (const list of lists) {
    groups.push({ list, cards: await listCards(boardId, list._id, signal) })
  }
  return groups
}

export async function moveCard(cardId, destinationListId, signal) {
  const card = await readCard(cardId, signal)
  const target = await api(listPath(card.boardId, destinationListId), { signal })
  if (!target?._id || target.deletedAt || target.linkedListId) {
    throw new Error('Choose an active list on the same board.')
  }
  if (card.listId === destinationListId) return card
  const body = { listId: target._id }
  if (target.swimlaneId) body.swimlaneId = target.swimlaneId
  await api(cardPath(card), { method: 'PUT', body, signal })
  const moved = await readCard(cardId, signal)
  if (moved.listId !== destinationListId) throw new Error('WeKan did not confirm the move. Refresh the board.')
  return moved
}

export async function setDue(card, dueAt, signal) {
  await api(cardPath(card), { method: 'PUT', body: { dueAt }, signal })
  const updated = await readCard(card._id, signal)
  if (Date.parse(updated.dueAt) !== Date.parse(dueAt)) {
    throw new Error('WeKan did not confirm the new due date. Refresh the board.')
  }
  return updated
}
