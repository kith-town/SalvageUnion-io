/**
 * One page per unit (ADR-066, hard rule R11): the sheet reads, and one button
 * opens it for writing: Edit, then Done.
 */

import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { SheetModeToggle } from '../SheetModeToggle'

const mode = (editing: boolean) => ({ editing, setEditing: mock((_: boolean) => undefined) })
const names = () => screen.getAllByRole('button').map(button => button.textContent)

describe('Edit and Done', () => {
  test('Edit opens the sheet for writing, Done closes it', () => {
    const reading = mode(false)
    const { unmount } = render(<SheetModeToggle mode={reading} />)
    expect(names()).toEqual(['Edit'])
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(reading.setEditing).toHaveBeenCalledWith(true)
    unmount()

    const editing = mode(true)
    render(<SheetModeToggle mode={editing} />)
    expect(names()).toEqual(['Done'])
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(editing.setEditing).toHaveBeenCalledWith(false)
  })
})
