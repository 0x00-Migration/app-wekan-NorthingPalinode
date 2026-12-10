// Review only. Case/spacing/compatibility variants are suggestions, never identities.
export function titleKey(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() : ''
}
export function duplicateTitles(groups, boardId, crossListsOnly = false) {
  const buckets = new Map(), seen = new Set()
  for (const {list, cards} of groups) {
    if (!list || !list._id || list.archived || list.deletedAt || list.linkedListId || (list.boardId && list.boardId !== boardId)) continue
    for (const card of cards) {
      if (!card?._id || seen.has(card._id) || card.archived || card.deletedAt || card.linkedId || (card.boardId && card.boardId !== boardId)) continue
      const key = titleKey(card.title)
      if (!key) continue
      seen.add(card._id)
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push({card, list})
    }
  }
  return [...buckets].filter(([,items]) => items.length>1 && (!crossListsOnly || new Set(items.map(x=>x.list._id)).size>1))
    .sort((a,b)=>b[1].length-a[1].length || a[0].localeCompare(b[0]))
}

// Discard partial reads. A list may become inaccessible while the review is open.
export async function readReviewLists(lists, boardId, read, current = () => true) {
  const eligible = lists.filter(list => list?._id && !list.archived && !list.deletedAt &&
    !list.linkedListId && (!list.boardId || list.boardId === boardId))
  const result = Array(eligible.length)
  let index = 0, failed = false
  async function worker() {
    while (!failed && current() && index < eligible.length) {
      const at = index++, list = eligible[at]
      try { result[at] = {list, cards: await read(list._id)} }
      catch (err) { failed = true; throw err }
    }
  }
  // Finish already-started reads before exposing Retry, so rapid retries cannot stack workers.
  const done = await Promise.allSettled(Array.from({length: Math.min(3, eligible.length)}, worker))
  const error = done.find(result => result.status === 'rejected')
  if (error) throw error.reason
  return current() ? result : null
}
