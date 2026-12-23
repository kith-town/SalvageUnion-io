/** A sheet's floating Undo and Roll: Undo only while there is a change to take back. */

import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { SheetFloats } from '../SheetFloats'

const undo = (standing: boolean, next?: string) => ({
  standing,
  next,
  undoLast: mock(async () => true)
})
const button = (name: string) => screen.queryByRole('button', { name })

describe('SheetFloats', () => {
  test('Roll opens the steps', () => {
    const onRoll = mock(() => {})
    render(<SheetFloats undo={null} onRoll={onRoll} />)
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(onRoll).toHaveBeenCalledTimes(1)
  })

  test('Undo stands only while there is a change to take back, and names it', () => {
    const none = undo(false)
    const { rerender } = render(<SheetFloats undo={none} onRoll={() => {}} />)
    expect(button('Undo')).toBeNull()
    const one = undo(true, 'HP 10 to 9')
    rerender(<SheetFloats undo={one} onRoll={() => {}} />)
    expect(button('Undo')?.getAttribute('title')).toBe('Undo: HP 10 to 9')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(one.undoLast).toHaveBeenCalledTimes(1)
  })

  test('Undo hands the focus to Roll as it leaves with it', () => {
    const { rerender } = render(<SheetFloats undo={undo(true)} onRoll={() => undefined} />)
    button('Undo')?.focus()
    rerender(<SheetFloats undo={undo(false)} onRoll={() => undefined} />)
    expect(document.activeElement).toBe(button('Roll'))
  })
})
