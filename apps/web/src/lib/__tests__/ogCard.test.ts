import { describe, expect, it } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { OG_CARD_HEIGHT, OG_CARD_WIDTH, tokens } from '../../components/index'
import { ogAddress, ogCardFor, ogImagePath, ogMetaFor } from '../ogCard'

describe('the og canvas', () => {
  it('is the 1200×630 BaseLayout declares for every og:image', () => {
    expect([OG_CARD_WIDTH, OG_CARD_HEIGHT]).toEqual([1200, 630])
  })
})

describe('ogCardFor', () => {
  const scrapper = SalvageUnionReference.Chassis.getByName('Scrapper')
  if (!scrapper) throw new Error('no Scrapper')

  it('prints the bare path in the foot, as board OgCard does', () => {
    expect(ogCardFor('chassis', 'scrapper', scrapper).address).toBe('/chassis/scrapper')
  })

  it("draws a chassis's chips from its entity model, as its other forms do: TL first, MODS", () => {
    const card = ogCardFor('chassis', 'scrapper', scrapper)
    if (!('stats' in card)) throw new Error('no stats')
    // Its one chip set, in the stat order: Cargo and Heat are its Page's.
    expect(card.stats.map(stat => stat.label.toUpperCase())).toEqual([
      'TL',
      'SV',
      'SP',
      'EP',
      'SYS',
      'MODS'
    ])
    expect(card.stats.find(stat => stat.label === 'SP')?.value).toBe(
      String(scrapper.structurePoints)
    )
  })

  it('addresses a pattern by its own page', () => {
    const pattern = scrapper.patterns?.[0]
    if (!pattern) throw new Error('Scrapper has no pattern')
    const card = ogCardFor('chassis', 'scrapper', scrapper, pattern, 'tow-rig')
    expect(card.address).toBe('/chassis/scrapper/pattern/tow-rig')
  })
})

describe('ogAddress', () => {
  it('prints the page path without its trailing slash', () => {
    expect(ogAddress('/abilities/mass-field-repair/')).toBe('/abilities/mass-field-repair')
  })

  it('steps a path too long for the foot down to the slug, never clipping it', () => {
    expect(ogAddress('/roll-tables/salvage-cache-table-reclamation-of-the-wastes/')).toBe(
      '/salvage-cache-table-reclamation-of-the-wastes'
    )
  })
})

describe('ogMetaFor', () => {
  const scrapper = SalvageUnionReference.Chassis.getByName('Scrapper')
  if (!scrapper) throw new Error('no Scrapper')
  const meta = ogMetaFor(ogCardFor('chassis', 'scrapper', scrapper))

  it('titles the preview with the name, its kind and the site, as a page title (RR7-15)', () => {
    expect(meta.ogTitle).toBe('Scrapper · Chassis · SalvageUnion.io')
  })

  it('describes it by its kind and cite, never the body', () => {
    expect(meta.ogDescription.startsWith('Chassis · Workshop Manual · ')).toBe(true)
  })

  it('takes the theme colour from the band, as a literal a meta tag can carry', () => {
    expect(meta.themeColor).toBe(tokens.color.mech)
  })

  it('titles a glossary name as the glossary spells it', () => {
    const bioTitan = SalvageUnionReference.Keywords.getByName('Bio-titan')
    if (!bioTitan) throw new Error('no bio-titan keyword')
    expect(ogMetaFor(ogCardFor('keywords', 'bio-titan', bioTitan)).ogTitle).toBe(
      'Bio-titan · Keyword · SalvageUnion.io'
    )
  })
})

describe('ogImagePath', () => {
  it('mirrors the item page URL', () => {
    expect(ogImagePath('classes', 'engineer')).toBe('/classes/engineer.og.png')
  })

  it('addresses a chassis pattern as an entity in its own right', () => {
    expect(ogImagePath('chassis', 'atlas', 'mk8')).toBe('/chassis/atlas/pattern/mk8.og.png')
  })
})
