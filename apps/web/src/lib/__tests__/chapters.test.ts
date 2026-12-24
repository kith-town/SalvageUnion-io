import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { AREA_NAV } from '../../components/unionBar/areaNav.model'
import {
  buildChapters,
  CHAPTER_REFS,
  CONTENTS,
  chapterForSchema,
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
      ['Pilots', 'pilot'],
      ['Mechs', 'mech'],
      ['Union Crawler', 'crawler'],
      ['NPCs & Creatures', 'adversary'],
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
    expect(chapterForSchema('abilities').title).toBe('Pilots')
    expect(chapterForSchema('npcs').tone).toBe('adversary')
    expect(chapterForSchema('roll-tables').title).toBe('Rules & Reference')
    expect(chapterForSchema('guides').tone).toBe('rules')
  })

  test('a schema no chapter gathers falls back to Contents', () => {
    expect(chapterForSchema('actions')).toEqual(CONTENTS)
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
