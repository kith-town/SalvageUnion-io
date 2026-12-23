/**
 * A sheet's Roll through what Undo, Redo and the outbox do to its changes: a
 * payment that does not stand hides its rolls, also under the op it went up
 * in, and one that stands again shows them.
 */

import { expect, test } from 'bun:test'
import type { CoreRollResult } from 'salvageunion-reference/rules'
import { noteFold } from '../../../replica/madeHere'
import type { Result, Written } from '../rollSteps.model'
import {
  changed,
  isLast,
  NOTHING_WRITTEN,
  onShow,
  standing,
  withRollsLeft
} from '../rollSteps.model'

const wrote = (...ops: string[]): Written => ({ ops, alone: ops.length === 1 })
const since = (made: string[], ...back: string[]) => ({ made, back: new Set(back) })

const result = (roll: number, over: Partial<Result> = {}): Result => ({
  at: 'result',
  action: null,
  table: 'Core Mechanic',
  roll: { roll } as CoreRollResult,
  spent: null,
  paid: NOTHING_WRITTEN,
  picks: null,
  more: 0,
  push: null,
  meltdown: false,
  marked: null,
  ...over
})

test('a payment taken back hides its result, and a list opened since still leads to it', () => {
  const paid = result(9, { paid: wrote('pay'), more: 2 })
  expect(standing(paid, since(['pay'], 'pay'))).toBeNull()
  const list = { at: 'pick' as const, from: withRollsLeft(paid) }
  expect(standing(list, since(['pay'], 'pay'))?.from).toBeNull()
  expect(standing(list, since(['pay']))?.from).toMatchObject({ more: 2 })
  expect(onShow(paid, since(['pay'], 'pay'))).toBeNull()
})

test('a payment made offline goes by the op it went up in', () => {
  const paid = result(9, { paid: wrote('early'), more: 1 })
  expect(isLast(paid, since(['early']))).toBe(true)
  noteFold('early', 'late')
  expect(isLast(paid, since(['early', 'late']))).toBe(false)
  expect(standing(paid, since(['early', 'late'], 'late'))).toBeNull()
  // Undo would take back what went up with it.
  const later = result(3, { paid: wrote('late') })
  expect(isLast(later, since(['early', 'late']))).toBe(false)
})

test('a Push taken back goes to its roll, which can be Pushed again', () => {
  const before = result(4, { paid: wrote('p1') })
  const pushed = {
    ...before,
    roll: result(15).roll,
    push: { text: '', wrote: wrote('p2'), before }
  }
  const now = since(['p1', 'p2'], 'p2')
  expect(standing(pushed, now)).toMatchObject({ roll: { roll: 4 }, push: null })
  expect(isLast(before, now)).toBe(true)
  const again = { text: 'again', wrote: wrote('p3'), before }
  expect(changed(pushed, before, { push: again })).toMatchObject({ push: { text: 'again' } })
})

test('a Mech no longer marked Destroyed has its meltdown to answer again', () => {
  const marked = result(4, { marked: wrote('mark') })
  expect(standing(marked, since(['mark'], 'mark'))).toMatchObject({ meltdown: true, marked: null })
})
