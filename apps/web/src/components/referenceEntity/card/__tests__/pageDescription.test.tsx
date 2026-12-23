/**
 * A Page's lore leads its main column as plain prose (best, revision 8,
 * replacing R43's Description Slab and R61's side column): no heading, no
 * panel, before the rules; a chassis's stats and ability lead it (RR6-06).
 */
import { expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { ReferenceEntityCard } from '../ReferenceEntityCard'

const page = () => {
  const gopher = SalvageUnionReference.Chassis.getByName('Gopher')
  if (!gopher) throw new Error('fixture missing: gopher')
  return render(<ReferenceEntityCard data={gopher} presentation="page" />).container
}

test('the entity’s own words are plain prose, under no Description heading', () => {
  const container = page()
  expect(container.querySelector('.su-manual__lore')).toBeNull()
  const prose = container.querySelector('.su-manual__main .su-entity-page__prose')
  expect(prose?.textContent).toContain('Gopher')
  expect([...container.querySelectorAll('h2, h3')].some(h => h.textContent === 'Description')).toBe(
    false
  )
})

test('a chassis reads its art, stats and ability beside its words (RR6-06)', () => {
  const container = page()
  const main = container.querySelector('.su-manual__main')
  const kids = [...(main?.children ?? [])].map(kid => kid.className)
  expect(kids[0]).toContain('su-entity-page__prose')
  const side = container.querySelector('.su-manual__side')
  for (const [at, name] of ['su-manual__art', 'su-manual__stats', 'su-manual__ability'].entries())
    expect(side?.children[at]?.classList.contains(name)).toBe(true)
  // The side comes first in the markup, so Tab reads what the eye does.
  expect(side?.compareDocumentPosition(main as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})
