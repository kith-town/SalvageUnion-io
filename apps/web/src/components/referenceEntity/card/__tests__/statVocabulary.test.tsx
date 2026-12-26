/**
 * The card's stat/trait VOCABULARY, checked against how the rulebook prints it.
 *
 * - A qualified trait reads with its parameter on the quiet line: the book's
 *   "Burn (2) // Explosive (2) // Heavy // Uses (3)" becomes "Burn 2 ·
 *   Explosive 2 · Heavy · Uses 3", in the same order. A non-numeric amount
 *   (Uses/Destroy) reads like any other.
 * - Every card says its stats in words ("Tech 1 · 12 SP"), at every size.
 */
import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { SalvageUnionReference } from 'salvageunion-reference'
import { ReferenceEntityCard } from '../ReferenceEntityCard'

const action = (name: string) => {
  const found = SalvageUnionReference.Actions.getByName(name)
  if (!found) throw new Error(`${name} action fixture missing`)
  return found
}

const mule = () => {
  const found = SalvageUnionReference.Chassis.getByName('Mule')
  if (!found) throw new Error('Mule fixture missing')
  return found
}

/** Rendered text, whitespace-collapsed, for substring assertions. */
const textOf = (node: Parameters<typeof render>[0]) =>
  (render(node).container.textContent ?? '').replace(/\s+/g, ' ')

/** Each trait's text: its name, then its parameter. */
const tagsOf = (node: Parameters<typeof render>[0]) =>
  [...render(node).container.querySelectorAll<HTMLElement>('[data-tag]')].map(el => el.textContent)

describe('trait rendering (E17: a trait with its parameter)', () => {
  test('a NUMERIC uses amount is its parameter', () => {
    expect(tagsOf(<ReferenceEntityCard data={action('Beta Fission Gun')} />)).toContain('Uses 3')
  })

  test('a NON-NUMERIC uses amount is a parameter too', () => {
    expect(tagsOf(<ReferenceEntityCard data={action('Armour Plating')} />)).toContain(
      'Uses Destroy'
    )
  })

  test('the traits are alphabetical with Uses last, with no "//" line', () => {
    const node = <ReferenceEntityCard data={action('Beta Fission Gun')} />
    expect(tagsOf(node)).toEqual(['Burn 2', 'Energy', 'Explosive 2', 'Heavy', 'Uses 3'])
    expect(textOf(node)).not.toContain('//')
  })
})

describe('stats in words', () => {
  test('a compact card says its Tech and SP, within its budget (C3)', () => {
    const text = textOf(<ReferenceEntityCard data={mule()} size="compact" />)
    expect(text).toContain('Tech 1 · 12 SP')
    // A chassis's other measures are the full card's, the Page's and the Peek's.
    for (const label of ['EP', 'Salvage Value', 'System Slots']) expect(text).not.toContain(label)
  })

  test('a full card says the rest, with no code to look up', () => {
    const text = textOf(<ReferenceEntityCard data={mule()} size="full" />)
    expect(text).toContain(
      'Tech 1 · Salvage Value 7 · 12 SP · 4 EP · 16 System Slots · 2 Module Slots'
    )
    for (const code of ['TL', 'SV', 'SYS', 'MODS']) expect(text).not.toContain(code)
  })
})
