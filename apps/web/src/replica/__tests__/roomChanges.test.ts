import { expect, test } from 'bun:test'
import { changesGames } from '../roomChanges'

test('the Games reads go again for what can change them, never for a sheet in play', () => {
  expect(changesGames({ type: 'snapshot' })).toBe(true)
  expect(changesGames({ type: 'gone' })).toBe(true)
  expect(changesGames({ type: 'links' })).toBe(true)
  // A crawler's name is in its Campaign's own answer.
  expect(changesGames({ type: 'applied', op: { patch: { name: 'Rust Bucket' } } })).toBe(true)
  const patch = { damage: 3 }
  expect(changesGames({ type: 'applied', op: { seq: 2, patch } })).toBe(false)
  // Its first change: a template's Campaign counts one fewer untouched.
  expect(changesGames({ type: 'applied', op: { seq: 1, patch } })).toBe(true)
  expect(changesGames({ type: 'record' })).toBe(false)
  // The plan rides no socket: a record says it is another now.
  expect(changesGames({ type: 'record', reread: true })).toBe(true)
  expect(changesGames({ type: 'presence' })).toBe(false)
})
