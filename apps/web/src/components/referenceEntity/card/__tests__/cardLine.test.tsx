import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { ReferenceEntityCard } from '../ReferenceEntityCard'

const lineOf = (name: string): string => {
  const entity = (['equipment', 'systems', 'modules'] as const)
    .flatMap(schema => SalvageUnionReference.findAllIn(schema, () => true) as RefMetaEntity[])
    .find(item => item.name === name)
  if (!entity) throw new Error(`no ${name}`)
  const { container } = render(<ReferenceEntityCard data={entity} size="compact" />)
  return container.querySelector('.su-fact-line')?.textContent ?? ''
}

describe("a card's quiet line", () => {
  test('a lettered Tech Level reads by its name', () => {
    expect(lineOf('Holo Companion')).toContain('Crawler Level')
    expect(lineOf('Mecha Companion')).toContain('Crawler Level 3+')
    expect(lineOf('Bio-Talon')).toContain('Bio-Tech')
    expect(lineOf('Meld Tendrils')).toContain('Nanite')
    expect(lineOf('Holo Companion')).not.toContain('Tech CL')
  })

  test('a range is "Long Range", after the damage, however the data files it', () => {
    expect(lineOf('Custom Sniper Rifle')).toMatch(/^Damage [^·]+ · Long Range · /)
  })
})
