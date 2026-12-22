/**
 * One page per unit (ADR-066, hard rule R11): the sheet reads, and one button
 * opens it for writing: Edit, then Done. Beside it the door into Play; a
 * viewer who may not write sees the door alone. The door has its one name
 * (glossary §9, r3 H3): Open table, or Join session while the pilot's Game has
 * a session live; a pilot in no Game has no table to open, so its door reads
 * Play solo (r4 C7).
 */

import { describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { SheetModeToggle } from '../SheetModeToggle'

const mode = (editing: boolean) => ({ editing, setEditing: mock((_: boolean) => undefined) })
const names = () => screen.getAllByRole('button').map(button => button.textContent)

describe('Edit, Done and the door into Play', () => {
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

  test('the door stands beside it, and alone where the viewer may not write', () => {
    const onPlay = mock(() => undefined)
    const { unmount } = render(
      <SheetModeToggle mode={mode(false)} play={{ name: 'Rook', onPlay, gameId: 'g1' }} />
    )
    expect(names()).toEqual(['Edit', 'Open table'])
    fireEvent.click(screen.getByRole('button', { name: 'Open table as Rook' }))
    expect(onPlay).toHaveBeenCalledTimes(1)
    unmount()
    render(<SheetModeToggle mode={null} play={{ name: 'Rook', onPlay: () => {} }} />)
    expect(names()).toEqual(['Play solo'])
  })

  // SB4-08: "Open table" read as something for a shared table to a Pilot with none.
  test('a Pilot in no Campaign: the door says Play solo, and who plays', () => {
    const onPlay = mock(() => undefined)
    render(<SheetModeToggle mode={mode(false)} play={{ name: 'Rook', onPlay, gameId: null }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Play solo as Rook' }))
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Open table/ })).toBeNull()
  })
})
