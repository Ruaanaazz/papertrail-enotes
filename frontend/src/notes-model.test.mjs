import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isInbox, mergeRows, needsReview, similarNote } from './notes-model.mjs'

test('review includes only visible, due Inbox notes', () => {
  const note = { state: 'ACTIVE', category_id: null, quick: true, review_at: '2026-01-01T00:00:00Z' }
  assert.equal(isInbox(note), true)
  assert.equal(needsReview(note, Date.parse('2026-01-02')), true)
  for (const fields of [{ hidden: true }, { category_id: 2 }, { state: 'TRASH' }, { review_at: null }]) {
    assert.equal(needsReview({ ...note, ...fields }, Date.parse('2026-01-02')), false)
  }
})

test('similar lists require a matching title or two common items', () => {
  const existing = { id: 1, title: 'Market day', layout: 'SHOPPING', state: 'ACTIVE', details: [{text:'Oats'},{text:'Tea'}] }
  const draft = { title: 'Saturday', layout: 'SHOPPING', details: [{text:' oats '},{text:'TEA'}] }
  assert.equal(similarNote(draft, [existing]), existing)
  assert.equal(similarNote(draft, [{ ...existing, locked: true }]), undefined)
  assert.equal(similarNote({ ...draft, details: [{text:'tea'},{text:'tea'}] }, [existing]), undefined)
})

test('combining rows preserves distinct items and takes explicit new fields', () => {
  assert.deepEqual(mergeRows([{text:'Tea', quantity:'1 box', done:true},{text:'Milk'}],
    [{text:'tea', quantity:'', done:false},{text:'Honey'}]), [
    {text:'tea', quantity:'1 box', done:false},{text:'Milk'},{text:'Honey'},
  ])
})
