import { describe, expect, test } from 'bun:test'
import {
  duplicateKeysCheck,
  idsCheck,
  isUuidV4,
  selfCitationsCheck,
  slugsCheck,
  slugsOf,
} from '../datasetChecks'

/**
 * Salvage Union's settings on the kit's dataset checks. The real dataset is
 * clean, so a broken check and a working one look identical on it: each runs
 * here against a tiny bag.
 */

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('ids', () => {
  test('accepts a v4 UUID and rejects anything else', () => {
    expect(isUuidV4(A)).toBe(true)
    expect(isUuidV4('11111111-1111-1111-1111-111111111111')).toBe(false) // not v4
    expect(isUuidV4('pilot')).toBe(false)
  })

  test('finds a bad id and a repeat at any depth, within and across files', () => {
    const found = idsCheck({
      'systems.json': [{ id: A, actions: [{ id: 'bad', name: 'x' }] }, { id: A }],
      'guides.json': [{ id: B, steps: [{ id: B }] }],
    })
    expect(found.map((d) => [d.file, d.path])).toEqual([
      ['systems.json', '[0].actions[0]'],
      ['systems.json', '[1]'],
      ['guides.json', '[0].steps[0]'],
    ])
  })

  test('a non-string id is a finding, not skipped', () => {
    expect(idsCheck({ 'systems.json': [{ id: A, actions: [{ id: 12345 }] }] })).toHaveLength(1)
  })

  test('slug-id files are exempt from the UUID format but not from duplicates', () => {
    const found = idsCheck({ 'catalog-categories.json': [{ id: 'pilot' }, { id: 'pilot' }] })
    expect(found.map((d) => d.message)).toEqual([
      'id "pilot" is also used at catalog-categories.json [0]',
    ])
  })
})

describe('slugs', () => {
  test('two names that slug identically collide, named; different files do not', () => {
    const found = slugsCheck({
      'systems.json': [
        { name: 'Heavy Arm', source: 'Core', page: 3 },
        { name: 'Heavy-Arm' },
        { name: 'Light Arm' },
      ],
      'modules.json': [{ name: 'Heavy Arm' }],
    })
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ file: 'systems.json', path: 'heavy-arm' })
    expect(found[0]?.message).toStartWith(
      'rows [0] "Heavy Arm" (Core p.3), [1] "Heavy-Arm" share the slug "heavy-arm"'
    )
  })

  test("a pattern's former slug still answers, so it collides with a live name", () => {
    const row = { name: 'Mule', patterns: [{ name: 'Old', formerSlugs: ['hauler'] }] }
    expect(slugsOf(row)).toEqual(['mule', 'hauler'])
    expect(slugsCheck({ 'chassis.json': [row, { name: 'Hauler' }] })).toHaveLength(1)
  })

  test("a former slug that is the row's own, or repeats in it, is caught", () => {
    const own = { name: 'Mule', patterns: [{ name: 'Old', formerSlugs: ['mule'] }] }
    const twice = {
      name: 'Atlas',
      patterns: [
        { name: 'A', formerSlugs: ['old'] },
        { name: 'B', formerSlugs: ['old'] },
      ],
    }
    const found = slugsCheck({ 'chassis.json': [own, twice] })
    expect(found.map((d) => d.path)).toEqual(['[0]', '[1]'])
    expect(found[0]?.message).toStartWith('"Mule" answers to the slug "mule" twice')
  })
})

describe('duplicate keys and self-citations', () => {
  test('finds a key spelled twice in one object, with its lines', () => {
    const text = '[\n  {\n    "name": "Goliath",\n    "page": 24,\n    "page": 4\n  }\n]\n'
    const [found] = duplicateKeysCheck([['chassis.json', text]])
    expect(found).toMatchObject({ file: 'chassis.json', path: '[0]' })
    expect(found?.message).toContain('lines 4, 5')
  })

  test('flags an additional source that repeats its own citation, not a reprint', () => {
    const pc = { source: 'Salvage Union Starter Set', booklet: 'PC', page: 24 }
    const found = selfCitationsCheck({
      'chassis.json': [
        { ...pc, additionalSources: [{ ...pc, page: 25 }, pc] },
        { source: 'X', page: 1, patterns: [{ ...pc, additionalSources: [pc] }] },
      ],
    })
    expect(found.map((d) => d.path)).toEqual([
      '[0].additionalSources[1]',
      '[1].patterns[0].additionalSources[0]',
    ])
  })
})
