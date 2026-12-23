import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SplitPage } from '../SplitPage'

const realMatch = window.matchMedia
let turn: (beside: boolean) => void = () => undefined

/** A window that is `beside` wide, turned by `turn`. */
function windowOf(beside: boolean) {
  let matches = beside
  const heard = new Set<() => void>()
  window.matchMedia = (() => ({
    get matches() {
      return matches
    },
    addEventListener: (_: string, fn: () => void) => heard.add(fn),
    removeEventListener: (_: string, fn: () => void) => heard.delete(fn)
  })) as unknown as typeof window.matchMedia
  turn = next => {
    matches = next
    for (const fn of heard) fn()
  }
}

afterEach(() => {
  cleanup()
  window.matchMedia = realMatch
})

describe('SplitPage', () => {
  test('the side half follows the page on a phone, and keeps what is typed in it as the screen turns', () => {
    windowOf(true)
    render(
      <SplitPage
        tone="play"
        name="The Long Haul"
        sideLabel="This Campaign"
        side={<input aria-label="Notes" />}
      >
        <p>The crew</p>
      </SplitPage>
    )
    const notes = () => screen.getByLabelText<HTMLInputElement>('Notes')
    const inSide = () => notes().closest('[slot="rail"]') !== null
    expect(inSide()).toBe(true)
    fireEvent.change(notes(), { target: { value: 'Ask about the crawler' } })

    act(() => turn(false))

    expect(inSide()).toBe(false)
    expect(
      screen.getByText('The crew').compareDocumentPosition(notes()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(notes().value).toBe('Ask about the crawler')

    act(() => turn(true))

    expect(inSide()).toBe(true)
    expect(notes().value).toBe('Ask about the crawler')
  })
})
