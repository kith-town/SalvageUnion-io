/**
 * THE ONE LINK RULE (EDL E27, r4 F3): a reference term (a Mention, a Tag) is a
 * real link, and a press on it follows it, however soon: one link, one click.
 * Its Peek is hover's and the keyboard's focus's, with Open page on the plate.
 * On touch, which has no hover, a tap explains the term in place instead: it
 * opens the Peek (a sheet on a phone), Open page on it (r5 E4).
 */
import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { EntityRef } from 'salvageunion-reference'
import { SalvageUnionReference, toEntityModel } from 'salvageunion-reference'
import { EntitySurfaceProvider } from '../EntitySurface'
import { Mention } from '../forms/Mention'
import { PeekHost } from '../Peek'
import { Tag } from '../parts/Tags'

const burn = (): EntityRef => {
  const trait = SalvageUnionReference.Traits.getByName('Burn')
  if (!trait) throw new Error('Burn fixture missing')
  return toEntityModel(trait).ref
}

const hrefFor = (ref: EntityRef) => `/${ref.schemaName}/${ref.slug}/`

function renderTerm() {
  const ref = burn()
  render(
    <EntitySurfaceProvider value={{ hrefFor }}>
      <p>
        It gains the <Mention entityRef={ref}>Burn</Mention> Trait.
      </p>
      <PeekHost />
    </EntitySurfaceProvider>
  )
  return { ref, link: screen.getByRole('link', { name: 'Burn' }) }
}

/** Press `link`; true where the press was left to follow the link. */
function press(link: HTMLElement, init: MouseEventInit = {}): boolean {
  let followed = true
  act(() => {
    fireEvent.pointerDown(link, { pointerType: 'mouse', clientX: 5, clientY: 5 })
    fireEvent.pointerUp(link, { pointerType: 'mouse' })
    followed = fireEvent.click(link, init)
  })
  return followed
}

/** The keyboard reaches `link`: its Peek opens at once. */
function focus(link: HTMLElement) {
  act(() => link.focus())
}

describe('a press on a reference term', () => {
  test('follows its link at once and opens no Peek', () => {
    const { link } = renderTerm()
    expect(press(link)).toBe(true)
    expect(screen.queryByRole('tooltip')).toBeNull()
    // And again: never one click or two by how fast.
    expect(press(link)).toBe(true)
    expect(press(link, { ctrlKey: true })).toBe(true)
  })

  test('a press while its Peek is open follows the link and closes the Peek', async () => {
    const { link } = renderTerm()
    focus(link)
    await screen.findByRole('tooltip')
    expect(press(link)).toBe(true)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  test('a press while the pointer rests on it follows the link: the Peek on its way never opens', () => {
    const { link } = renderTerm()
    act(() => {
      fireEvent.pointerOver(link, { pointerType: 'mouse' })
    })
    expect(press(link)).toBe(true)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  test("the keyboard's focus opens the Peek, Open page on its plate; Enter follows the link", async () => {
    const { ref, link } = renderTerm()
    focus(link)
    const peek = await screen.findByRole('tooltip')
    await waitFor(() => expect(peek.querySelector('[data-peek-out]')).not.toBeNull())
    const out = peek.querySelector('[data-peek-out]')
    expect(out?.textContent).toBe('Open page')
    expect(out?.getAttribute('href')).toBe(`/traits/${ref.slug}/`)
    // Focus never moves into a Peek (E16): the term is the keyboard's link.
    expect(out?.getAttribute('tabindex')).toBe('-1')
    let followed = false
    act(() => {
      followed = fireEvent.click(link, { detail: 0 })
    })
    expect(followed).toBe(true)
  })

  test('a linked Tag is a term too', async () => {
    const ref = burn()
    render(
      <EntitySurfaceProvider value={{ hrefFor }}>
        <Tag tag={{ key: 'burn', name: 'Burn', param: '2', ref }} linkable />
        <PeekHost />
      </EntitySurfaceProvider>
    )
    const chip = screen.getByRole('link', { name: 'Burn: 2' })
    focus(chip)
    const peek = await screen.findByRole('tooltip')
    await waitFor(() => expect(peek.querySelector('[data-peek-out]')).not.toBeNull())
    expect(press(chip)).toBe(true)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  test('on a phone the Peek is a sheet at the foot of the screen, Open page pinned under its card', async () => {
    const real = window.matchMedia
    // Below the ladder's first rung: no `(width >= …)` query matches.
    window.matchMedia = ((query: string) =>
      ({ matches: false, media: query }) as MediaQueryList) as typeof window.matchMedia
    try {
      const { link } = renderTerm()
      // A Tab on a narrow window opens nothing: the sheet would cover the prose.
      focus(link)
      expect(screen.queryByRole('tooltip')).toBeNull()
      act(() => {
        fireEvent.pointerDown(link, { pointerType: 'touch', clientX: 5, clientY: 5 })
        fireEvent.pointerUp(link, { pointerType: 'touch' })
        fireEvent.click(link)
      })
      const peek = await screen.findByRole('tooltip')
      expect(peek.hasAttribute('data-peek-sheet')).toBe(true)
      expect(peek.style.position).toBe('fixed')
      expect(peek.style.bottom).toBe('0px')
      expect(peek.style.maxHeight).toBe('80dvh')
      await waitFor(() => expect(peek.querySelector('[data-peek-out]')).not.toBeNull())
      // The card scrolls; the way out is its sibling, outside the scroll.
      const out = peek.querySelector('[data-peek-out]')?.parentElement
      const card = out?.previousElementSibling as HTMLElement
      expect(card.style.overflowY).toBe('auto')
      expect(card.contains(out ?? null)).toBe(false)
      expect(out?.parentElement).toBe(peek)
      // A visible Close heads the sheet, outside the scroll (r3 C3): Back and
      // a press outside are ways out the sheet itself never shows.
      const close = within(peek).getByRole('button', { name: 'Close' })
      expect(card.contains(close)).toBe(false)
      fireEvent.click(close)
      await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    } finally {
      window.matchMedia = real
    }
  })

  test('on a narrow window Enter opens the Peek, and again follows the link', async () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) =>
      ({ matches: false, media: query }) as MediaQueryList) as typeof window.matchMedia
    try {
      const { link } = renderTerm()
      focus(link)
      expect(press(link)).toBe(false)
      await screen.findByRole('tooltip')
      expect(press(link)).toBe(true)
    } finally {
      window.matchMedia = real
    }
  })

  test('on touch a tap opens the term’s Peek in place, Open page on it, and does not follow (r5 E4)', async () => {
    const { ref, link } = renderTerm()
    let followed = true
    act(() => {
      fireEvent.pointerDown(link, { pointerType: 'touch', clientX: 5, clientY: 5 })
      fireEvent.pointerUp(link, { pointerType: 'touch' })
      followed = fireEvent.click(link)
    })
    expect(followed).toBe(false)
    const peek = await screen.findByRole('tooltip')
    await waitFor(() => expect(peek.querySelector('[data-peek-out]')).not.toBeNull())
    expect(peek.querySelector('[data-peek-out]')?.getAttribute('href')).toBe(`/traits/${ref.slug}/`)
    // A mouse's press after it is a click again: it follows the link.
    expect(press(link)).toBe(true)
  })
})

describe("a list's row name on a phone (r8 G4)", () => {
  test('focus with no hover to read by opens no Peek: the tap opens the page', async () => {
    const real = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query.includes('hover: none'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    })) as unknown as typeof window.matchMedia
    try {
      render(
        <EntitySurfaceProvider value={{ hrefFor }}>
          <table className="su-ledger__table">
            <tbody>
              <tr>
                <th>
                  <Mention entityRef={burn()} goes>
                    Burn
                  </Mention>
                </th>
              </tr>
            </tbody>
          </table>
          <PeekHost />
        </EntitySurfaceProvider>
      )
      const link = screen.getByRole('link', { name: 'Burn' })
      // A tap whose press the Peek never saw (its host mounting under the finger).
      act(() => link.focus())
      await act(async () => {})
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      window.matchMedia = real
    }
  })
})
