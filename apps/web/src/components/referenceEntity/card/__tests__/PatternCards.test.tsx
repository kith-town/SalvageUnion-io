/**
 * A host's patterns as cards (EDL E26): each pattern's name links its Page, and
 * each part it lists links its entry, whose Page lists the pattern back.
 */
import { describe, expect, test } from 'bun:test'
import { render, within } from '@testing-library/react'
import type { RefObjectAnyPattern } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { srdHrefFor } from '../../../../lib/entityHref'
import { EntitySurfaceProvider } from '../../../index'
import { PatternCards } from '../PatternCards'

function cardsOf(name: string): HTMLElement[] {
  const chassis = SalvageUnionReference.Chassis.getByName(name)
  if (!chassis || !('patterns' in chassis)) throw new Error(`${name} fixture missing`)
  const { container } = render(
    <EntitySurfaceProvider value={{ hrefFor: srdHrefFor }}>
      <PatternCards
        chassis={chassis}
        patterns={chassis.patterns as RefObjectAnyPattern[]}
        as="h3"
      />
    </EntitySurfaceProvider>
  )
  return [...container.querySelectorAll<HTMLElement>('.su-pattern-cards > li')]
}

describe('PatternCards', () => {
  test('a card a pattern: its name and each part it names link their Pages', () => {
    const [hauler] = cardsOf('Mule')
    if (!hauler) throw new Error('no cards')
    const name = within(hauler).getByRole('heading', { level: 3 }).querySelector('a')
    expect(name?.getAttribute('href')).toMatch(/^\/chassis\/mule\//)
    expect(within(hauler).getByRole('link', { name: 'Escape Hatch' }).getAttribute('href')).toBe(
      '/systems/escape-hatch/'
    )
    // What it changes, a line a kind: no slot or Scrap totals (r8 E11).
    const kinds = [...hauler.querySelectorAll('.su-pattern-card__kind')].map(dt => dt.textContent)
    expect(kinds[0]).toBe('Systems')
    expect(kinds.every(kind => ['Systems', 'Modules', 'Drones'].includes(kind ?? ''))).toBe(true)
  })

  test('a pattern over its chassis’s slots says it is as printed, on it alone (r3 C5, r4 E16)', () => {
    const cards = cardsOf('Atlas')
    const noted = cards.filter(card =>
      card.textContent?.includes('Over its limit as printed in the book')
    )
    expect(noted.length).toBeGreaterThan(0)
    expect(noted.length).toBeLessThan(cards.length)
  })
})
