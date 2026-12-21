import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { AREA_NAV } from '../../components/unionBar/areaNav.model'
import {
  bandFillFor,
  buildChapters,
  CHAPTER_REFS,
  CONTENTS,
  chapterForSchema,
  listingBandFillFor,
  sectionHrefFor
} from '../chapters'

/**
 * The SRD's chapters: the index the home page prints, the nav
 * drawer freezes and every listing and entity page's band and trail read.
 */
describe('buildChapters', () => {
  const chapters = buildChapters()

  test('the book’s five chapters, in its order, each in its colour', () => {
    expect(chapters.map(c => [c.title, c.tone])).toEqual([
      ['Pilot Bay', 'pilot'],
      ['Mech Workshop', 'mech'],
      ['Union Crawler', 'crawler'],
      ['Denizens of the Wasteland', 'adversary'],
      ['Rules & Reference', 'rules']
    ])
  })

  test('every catalogued schema is in exactly one chapter, so nothing drops off the index', () => {
    const catalogued = SalvageUnionReference.CatalogCategories.all().flatMap(c => c.schemas)
    const indexed = chapters.flatMap(c => c.rows.map(row => row.schemaId))
    expect([...indexed].sort()).toEqual([...new Set(catalogued)].sort())
    expect(new Set(indexed).size).toBe(indexed.length)
  })

  test('Rules & Reference leads with what a table reaches for: guides, then roll tables', () => {
    const rules = chapters.find(c => c.id === 'rules-reference')
    expect(rules?.rows.slice(0, 2).map(row => row.schemaId)).toEqual(['guides', 'roll-tables'])
  })

  test('rows link to their listing; chapters to their anchor on the Reference’s home', () => {
    const mech = chapters.find(c => c.id === 'mech-workshop')
    expect(mech?.href).toBe('/mechs/')
    expect(mech?.rows[0]?.href).toBe('/chassis/')
  })
})

describe('chapterForSchema', () => {
  test('a schema wears its chapter’s band', () => {
    expect(chapterForSchema('chassis').tone).toBe('mech')
    expect(chapterForSchema('abilities').title).toBe('Pilot Bay')
    expect(chapterForSchema('npcs').tone).toBe('adversary')
    expect(chapterForSchema('roll-tables').title).toBe('Rules & Reference')
    expect(chapterForSchema('guides').tone).toBe('rules')
  })

  test('a schema no chapter gathers falls back to Contents', () => {
    expect(chapterForSchema('actions')).toEqual(CONTENTS)
  })
})

describe('listingBandFillFor', () => {
  test('the systems and modules indexes wear TL1 blue; every other listing its chapter', () => {
    expect(listingBandFillFor('systems')).toBe('var(--color-tl-1)')
    expect(listingBandFillFor('modules')).toBe('var(--color-tl-1)')
    expect(listingBandFillFor('drones')).toBe('var(--color-tl-1)')
    expect(listingBandFillFor('chassis')).toBeUndefined()
    expect(listingBandFillFor('equipment')).toBeUndefined()
  })
})

describe('bandFillFor', () => {
  const systemAt = (techLevel: number | 'B' | 'N') => {
    const system = SalvageUnionReference.Systems.all().find(s => s.techLevel === techLevel)
    if (!system) throw new Error(`no system at tech level ${techLevel}`)
    return system
  }

  test('a system or module show page wears its tech level’s blue, head and foot (§3.8)', () => {
    expect(bandFillFor('systems', systemAt(1))).toBe('var(--color-tl-1)')
    expect(bandFillFor('systems', systemAt(6))).toBe('var(--color-tl-6)')
    expect(bandFillFor('systems', systemAt('B'))).toBe('var(--color-tl-b)')
    const module = SalvageUnionReference.Modules.all().find(m => m.techLevel === 2)
    if (!module) throw new Error('no module at tech level 2')
    expect(bandFillFor('modules', module)).toBe('var(--color-tl-2)')
  })

  test('drones and vehicles wear their tech level’s band, equipment its chapter’s, as their cards do', () => {
    const equipment = SalvageUnionReference.Equipment.all().find(e => e.techLevel === 1)
    const drone = SalvageUnionReference.Drones.all().find(e => e.techLevel === 5)
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    if (!equipment || !drone || !vehicle) throw new Error('fixtures missing')
    expect(bandFillFor('equipment', equipment)).toBeUndefined()
    expect(bandFillFor('drones', drone)).toBe('var(--color-tl-5)')
    expect(bandFillFor('vehicles', vehicle)).toMatch(/^var\(--color-tl-/)
  })

  test('a Hybrid Class wears the tier rust; a Core class and a chassis their chapter’s', () => {
    const classes = SalvageUnionReference.Classes.all()
    const hybrid = classes.find(c => 'hybrid' in c && c.hybrid === true)
    const core = classes.find(c => !('hybrid' in c && c.hybrid === true))
    const chassis = SalvageUnionReference.Chassis.all()[0]
    if (!hybrid || !core || !chassis) throw new Error('fixtures missing')
    expect(bandFillFor('classes', hybrid)).toBe('var(--color-tier-hybrid)')
    expect(bandFillFor('classes', core)).toBeUndefined()
    expect(bandFillFor('chassis', chassis)).toBeUndefined()
    expect(bandFillFor('not-a-schema', chassis)).toBeUndefined()
  })

  test('tech level 3 wears its own blue: the foot is the band’s colour, no deeper shade', () => {
    expect(bandFillFor('systems', systemAt(3))).toBe('var(--color-tl-3)')
  })

  test('an ability’s show page wears its tier’s colour, as its Compact does on the index', () => {
    const inTree = (tree: string) => {
      const ability = SalvageUnionReference.Abilities.all().find(a => a.tree === tree)
      if (!ability) throw new Error(`no ability in ${tree}`)
      return ability
    }
    expect(bandFillFor('abilities', inTree('Hacking'))).toBeUndefined()
    expect(bandFillFor('abilities', inTree('Advanced Hacking'))).toBe('var(--color-tier-hybrid)')
    expect(bandFillFor('abilities', inTree('Cyborg'))).toBe('var(--color-tier-hybrid)')
    expect(bandFillFor('abilities', inTree('Legendary Hacker'))).toBe('var(--color-crawler-band)')
  })

  test('every other show page wears its chapter’s band', () => {
    const [chassis] = SalvageUnionReference.Chassis.all()
    if (!chassis) throw new Error('fixtures missing')
    expect(bandFillFor('chassis', chassis)).toBeUndefined()
  })
})

/** RR-17: one name per section, and the page's own section marked in the sub-navigation. */
describe('the sub-navigation and the chapters', () => {
  const links = AREA_NAV.reference.links

  test('a chapter has one name: the sub-navigation says what its page and the Contents say', () => {
    for (const chapter of CHAPTER_REFS) {
      const link = links.find(item => item.href === chapter.href)
      expect(link?.label).toBe(chapter.title)
    }
  })

  test('a page sits under its section: its own listing, else its chapter', () => {
    const hrefs = links.map(link => link.href)
    expect(sectionHrefFor('/pilots/', hrefs)).toBe('/pilots/')
    expect(sectionHrefFor('/guides/heat/', hrefs)).toBe('/guides/')
    expect(sectionHrefFor('/roll-tables/', hrefs)).toBe('/roll-tables/')
    expect(sectionHrefFor('/chassis/atlas/pattern/throne/', hrefs)).toBe('/mechs/')
    expect(sectionHrefFor('/classes/hacker/', hrefs)).toBe('/pilots/')
    expect(sectionHrefFor('/keywords/heat/', hrefs)).toBe('/rules/')
    expect(sectionHrefFor('/', hrefs)).toBeUndefined()
    expect(sectionHrefFor('/changelog/', hrefs)).toBeUndefined()
  })
})
