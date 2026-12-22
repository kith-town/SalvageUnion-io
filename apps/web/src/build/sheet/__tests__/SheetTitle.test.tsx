/**
 * A unit's name, written on its band: trimmed, never empty, and selected for
 * typing once when the unit was just made or copied.
 */

import { describe, expect, test } from 'bun:test'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SheetTitle } from '../SheetTitle'

/** Open the name's field, type `value` and commit it. */
function rename(value: string) {
  const control = () => screen.getByLabelText('Edit name')
  fireEvent.click(control())
  fireEvent.change(control(), { target: { value } })
  fireEvent.keyDown(control(), { key: 'Enter' })
}

const nothing = () => undefined

describe('renaming a unit', () => {
  test('writes the trimmed name', async () => {
    const names: string[] = []
    render(<SheetTitle rename={{ id: 'm1', value: 'Scrapper', onSave: n => names.push(n) }} />)
    rename('  Old Rusty  ')
    await waitFor(() => expect(names).toEqual(['Old Rusty']))
  })

  test('an empty name, or the same one, is never written', async () => {
    const names: string[] = []
    render(<SheetTitle rename={{ id: 'm1', value: 'Scrapper', onSave: n => names.push(n) }} />)
    rename('   ')
    await waitFor(() => expect(screen.getByLabelText('Edit name').tagName).not.toBe('INPUT'))
    rename('Scrapper')
    await waitFor(() => expect(screen.getByLabelText('Edit name').tagName).not.toBe('INPUT'))
    expect(names).toEqual([])
  })
})

describe('a Mech just built or copied (r7 G4, G5)', () => {
  test('opens with its name selected for typing, once', async () => {
    const { typeNameOnArrival, nameAwaitsTyping } = await import('../nameOnArrival.model')
    const { useSheetModeStore } = await import('../sheetMode.model')
    useSheetModeStore.getState().setEditing(false)
    typeNameOnArrival('m-new')
    // Its sheet opens in Edit, where the name is written.
    expect(useSheetModeStore.getState().editing).toBe(true)
    const made = { id: 'm-new', value: 'Longhaul 1', onSave: nothing }
    const first = render(<SheetTitle rename={made} />)
    const field = screen.getByLabelText('Edit name') as HTMLInputElement
    expect(field.tagName).toBe('INPUT')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Longhaul 1'.length])
    expect(nameAwaitsTyping('m-new')).toBe(false)
    first.unmount()
    // A later visit opens as usual.
    render(<SheetTitle rename={made} />)
    expect(screen.getByLabelText('Edit name').tagName).not.toBe('INPUT')
    useSheetModeStore.getState().setEditing(false)
  })
})

describe('a copy opened over its original’s sheet (r8 E5)', () => {
  test('still opens with its name selected', async () => {
    const { typeNameOnArrival } = await import('../nameOnArrival.model')
    const { useSheetModeStore } = await import('../sheetMode.model')
    const { rerender } = render(
      <SheetTitle rename={{ id: 'm-a', value: 'Tab B', onSave: nothing }} />
    )
    typeNameOnArrival('m-b')
    // The same route, the same sheet: only the Mech changes.
    rerender(<SheetTitle rename={{ id: 'm-b', value: 'Tab B 2', onSave: nothing }} />)
    const field = screen.getByLabelText('Edit name') as HTMLInputElement
    expect(field.tagName).toBe('INPUT')
    expect(document.activeElement).toBe(field)
    useSheetModeStore.getState().setEditing(false)
  })
})
