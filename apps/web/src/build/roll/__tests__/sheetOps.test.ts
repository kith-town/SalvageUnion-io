/**
 * What a sheet's Roll hears of this tab's changes: an Undo or Redo that is
 * refused, applied again or gone up in another moves its payment with it, and
 * an edit that was not saved leaves the roll the sheet's last.
 */

import { expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { noteFold, noteMade, stoodBack, unmadeUnless } from '../../../replica/madeHere'
import { sheetRedo, sheetUndo } from '../../../replica/provenance'
import { useSheetOps } from '../rollSteps.model'

const ID = 'mech-ops'
const make = (id: string, source = 'live-sheet') => act(() => noteMade({ id, unitId: ID, source }))
const hear = (ops: string[], back: boolean) => act(() => stoodBack(ops, back))

test('an Undo refused, then applied again, takes its payment back again', () => {
  const { result } = renderHook(() => useSheetOps(ID))
  make('pay')
  make('undo', sheetUndo('pay').source)
  hear(['pay'], true)
  hear(['undo'], true)
  expect(result.current.sheetOps.back.has('pay')).toBe(false)
  make('undo-again', sheetUndo('pay').source)
  noteFold('undo', 'undo-again')
  hear(['undo'], false)
  expect(result.current.sheetOps.back.has('pay')).toBe(true)
})

test('a Redo that went up in a later change is taken back with it', () => {
  const { result } = renderHook(() => useSheetOps(ID))
  make('spent')
  hear(['spent'], true)
  make('redo', sheetRedo('spent').source)
  hear(['spent'], false)
  make('later')
  noteFold('redo', 'later')
  hear(['later'], true)
  expect(result.current.sheetOps.back.has('spent')).toBe(true)
})

test('an edit that was not saved is not the last change', async () => {
  const { result } = renderHook(() => useSheetOps(ID))
  make('kept')
  make('lost')
  await act(async () => {
    await unmadeUnless([{ id: 'lost' }], Promise.reject(new Error('refused'))).catch(() => {})
  })
  expect(result.current.sheetOps.made).toEqual(['kept'])
})
