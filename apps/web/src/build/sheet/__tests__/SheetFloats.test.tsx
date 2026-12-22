/**
 * A sheet's floating Undo and Roll: Roll on the viewer's own sheet, saying the
 * Core Mechanic's result in a toast; Undo only while there is a change to take
 * back; neither inside Play.
 */

import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { SheetFloats } from '../SheetFloats'
import { SheetEmbedContext } from '../sheetEmbed.model'
import { SheetOwnsPage } from '../sheetTab.model'

beforeAll(hydrateStores)

const undo = (standing: boolean, next?: string) => ({
  standing,
  next,
  undoLast: mock(async () => {})
})
const button = (name: string) => screen.queryByRole('button', { name })

describe('SheetFloats', () => {
  test('Roll throws the die and says the result', async () => {
    render(<SheetFloats undo={null} />)
    const roll = screen.getByRole('button', { name: 'Roll' })
    expect(roll.getAttribute('title')).toBe('Roll 1d20 on the Core Mechanic')
    fireEvent.click(roll)
    await waitFor(() =>
      expect(document.body.textContent).toMatch(/Core Mechanic: rolled \d+ \(\d+(–\d+)?\)/)
    )
  })

  test('Undo stands only while there is a change to take back, and names it', () => {
    const none = undo(false)
    const { rerender } = render(<SheetFloats undo={none} />)
    expect(button('Undo')).toBeNull()
    const one = undo(true, 'HP 10 to 9')
    rerender(<SheetFloats undo={one} />)
    expect(button('Undo')?.getAttribute('title')).toBe('Undo: HP 10 to 9')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(one.undoLast).toHaveBeenCalledTimes(1)
  })

  test('Undo hands the focus to Roll as it leaves with it', () => {
    const { rerender } = render(<SheetFloats undo={undo(true)} />)
    button('Undo')?.focus()
    rerender(<SheetFloats undo={undo(false)} />)
    expect(document.activeElement).toBe(button('Roll'))
  })

  test('a sheet inside Play has neither', () => {
    render(
      <SheetOwnsPage.Provider value={false}>
        <SheetFloats undo={undo(true)} />
      </SheetOwnsPage.Provider>
    )
    render(
      <SheetEmbedContext.Provider value={{ show: () => undefined }}>
        <SheetFloats undo={undo(true)} />
      </SheetEmbedContext.Provider>
    )
    expect(button('Roll')).toBeNull()
    expect(button('Undo')).toBeNull()
  })
})
