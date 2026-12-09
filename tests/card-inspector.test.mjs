import { expect, test } from 'bun:test'
import { normalizeCardEdits, saveCardEdits } from '../public/dopame-card-inspector.js'

test('normalizes nonempty fields and a timezone date before a write', () => {
  expect(normalizeCardEdits({ label: ' Safety check ', due: '2026-12-11T09:00:00+08:00' }))
    .toEqual({ label: 'Safety check', due: '2026-12-11T01:00:00.000Z', title: '', item: '', comment: '' })
  expect(() => normalizeCardEdits({ title: 'Missing item' })).toThrow('both')
  expect(() => normalizeCardEdits({ due: '2026-02-31T09:00:00Z' })).toThrow('real calendar')
  expect(() => normalizeCardEdits({ due: '2026-12-11T09:00:00' })).toThrow('timezone')
  expect(() => normalizeCardEdits({ comment: '   ' })).toThrow('at least one')
})

test('reuses an assigned label/checklist, verifies changed due date and writes only a new comment', async () => {
  const state = {
    board: { labels: [{ _id: 'label', name: 'Blue' }] },
    card: { _id: 'card', boardId: 'board', labelIds: ['label'], checklists: [{ title: 'QA', items: [{ title: 'Read' }] }] },
    comments: []
  }
  const writes = []
  const verified = []
  const services = {
    details: async () => structuredClone(state),
    setDue: async (_, due) => { writes.push('due'); state.card.dueAt = due },
    api: async (path, { body }) => { writes.push(path); state.comments.push({ text: body.comment }) }
  }
  const edits = normalizeCardEdits({ label: 'Blue', title: 'QA', item: 'Read', comment: 'Ready', due: '2026-12-11T01:00:00Z' })
  const result = await saveCardEdits('board', 'card', edits, undefined, () => {}, (...keys) => verified.push(...keys), services)
  expect(writes).toEqual(['due', 'boards/board/cards/card/comments'])
  expect(verified).toEqual(['label', 'due', 'title', 'item', 'comment'])
  expect(result.comments).toEqual([{ text: 'Ready' }])
})

test('blocks a cross-board write and rejects a missing persisted readback', async () => {
  const noop = async () => {}
  const edits = normalizeCardEdits({ comment: 'Ready' })
  const other = { board: {}, card: { boardId: 'other' }, comments: [] }
  const same = { board: {}, card: { boardId: 'board' }, comments: [] }
  await expect(saveCardEdits('board', 'card', edits, undefined, () => {}, noop,
    { details: async () => other, api: () => { throw Error('must not write') } })).rejects.toThrow('on this board')
  await expect(saveCardEdits('board', 'card', edits, undefined, () => {}, noop,
    { details: async () => same, api: noop })).rejects.toThrow('did not confirm')
})
