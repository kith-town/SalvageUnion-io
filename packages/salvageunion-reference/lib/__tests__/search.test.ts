import { describe, expect, test } from 'bun:test'
import { resetAllForTesting, SalvageUnionReference } from '../index'
import { invalidateSearchIndex, search, searchIn } from '../search'
import { defined } from '../testing'

describe('Search API', () => {
  describe('search()', () => {
    test('should find entities by exact name match', () => {
      const results = search({ query: 'Railgun' })

      expect(results.length).toBeGreaterThan(0)
      const railgun = results.find(r => r.entityName === 'Railgun' && r.schemaName === 'systems')
      expect(railgun).toBeDefined()
      expect(railgun?.schemaName).toBe('systems')
    })

    test('should find entities by partial name match', () => {
      const results = search({ query: 'laser' })

      expect(results.length).toBeGreaterThan(0)
      // Should find various laser systems
      const laserNames = results.map(r => r.entityName)
      expect(laserNames.some(name => name.toLowerCase().includes('laser'))).toBe(true)
    })

    test('should find entities by description match', () => {
      const results = search({ query: 'damage' })

      expect(results.length).toBeGreaterThan(0)
      // Should find entities with "damage" in description
      const hasDescriptionMatch = results.some(r => r.matchedFields.includes('description'))
      expect(hasDescriptionMatch).toBe(true)
    })

    test('should return empty array for empty query', () => {
      const results = search({ query: '' })
      expect(results).toEqual([])
    })

    test('should return empty array for whitespace query', () => {
      const results = search({ query: '   ' })
      expect(results).toEqual([])
    })

    test('should filter by specific schemas', () => {
      const results = search({
        query: 'laser',
        schemas: ['systems']
      })

      expect(results.length).toBeGreaterThan(0)
      // All results should be from systems schema
      expect(results.every(r => r.schemaName === 'systems')).toBe(true)
    })

    test('should filter by multiple schemas', () => {
      const results = search({
        query: 'targeting',
        schemas: ['systems', 'modules']
      })

      expect(results.length).toBeGreaterThan(0)
      // All results should be from systems or modules
      expect(results.every(r => r.schemaName === 'systems' || r.schemaName === 'modules')).toBe(
        true
      )
    })

    test('should respect limit option', () => {
      const results = search({
        query: 'a', // Common letter, should match many
        limit: 10
      })

      expect(results.length).toBeLessThanOrEqual(10)
    })

    test('should sort by relevance score', () => {
      const results = search({ query: 'laser' })

      // Scores should be in descending order
      for (let i = 1; i < results.length; i++) {
        const prev = defined(results[i - 1])
        const curr = defined(results[i])
        expect(prev.matchScore).toBeGreaterThanOrEqual(curr.matchScore)
      }
    })

    test('should prioritize exact name matches', () => {
      const results = search({ query: 'Railgun' })

      // Exact match should be first
      const firstResult = defined(results[0])
      expect(firstResult.entityName).toBe('Railgun')
      expect(firstResult.matchScore).toBeGreaterThan(50) // High score for exact match
    })

    test('should be case-insensitive by default', () => {
      const lowerResults = search({ query: 'railgun' })
      const upperResults = search({ query: 'RAILGUN' })
      const mixedResults = search({ query: 'RailGun' })

      expect(lowerResults.length).toBeGreaterThan(0)
      expect(upperResults.length).toBe(lowerResults.length)
      expect(mixedResults.length).toBe(lowerResults.length)
    })

    test('multi-token queries AND across the name ("mining laser")', () => {
      // Pre-tokenization this returned 0 results: nothing contains the
      // contiguous substring "mining laser", but "Blue Mining Laser" holds
      // both tokens.
      const results = search({ query: 'mining laser' })

      expect(results.length).toBeGreaterThan(0)
      const topNames = results.slice(0, 3).map(r => r.entityName.toLowerCase())
      expect(topNames.some(n => n.includes('mining') && n.includes('laser'))).toBe(true)
    })

    test('tokens may match across different fields (AND semantics)', () => {
      const results = search({ query: 'heavy laser' })
      // Every result contains every token SOMEWHERE (name or other fields).
      expect(results.length).toBeGreaterThan(0)
      expect(results.every(r => r.matchedFields.length > 0)).toBe(true)
    })

    test('single-character typos in the name still match ("railgon")', () => {
      const results = search({ query: 'railgon' })
      expect(results.some(r => r.entityName === 'Railgun')).toBe(true)
    })

    test('typo-assisted matches rank below literal matches', () => {
      const literal = search({ query: 'railgun' })
      const typo = search({ query: 'railgon' })
      const literalTop = literal.find(r => r.entityName === 'Railgun')
      const typoTop = typo.find(r => r.entityName === 'Railgun')
      expect(literalTop).toBeDefined()
      expect(typoTop).toBeDefined()
      expect(defined(typoTop).matchScore).toBeLessThan(defined(literalTop).matchScore)
    })

    test('should include matched fields in results', () => {
      const results = search({ query: 'laser' })

      expect(results.length).toBeGreaterThan(0)
      // Should have matchedFields array
      const firstResult = defined(results[0])
      expect(firstResult.matchedFields).toBeDefined()
      expect(Array.isArray(firstResult.matchedFields)).toBe(true)
      expect(firstResult.matchedFields.length).toBeGreaterThan(0)
    })

    test('should include schema metadata in results', () => {
      const results = search({ query: 'laser' })

      expect(results.length).toBeGreaterThan(0)
      const firstResult = defined(results[0])
      expect(firstResult.schemaName).toBeDefined()
      expect(firstResult.schemaTitle).toBeDefined()
      expect(typeof firstResult.schemaTitle).toBe('string')
    })
  })

  describe('finding a rule without its name', () => {
    const first = (query: string) => search({ query, limit: 5 })[0]

    test('a question finds the guide it asks about', () => {
      expect(first('how does salvaging work')?.entityName).toBe('Salvaging')
    })

    test('another form of a word finds its rule', () => {
      const names = search({ query: 'overheating', limit: 5 }).map(r => r.entityName)
      expect(names).toContain('Overheat')
    })

    test('a stat abbreviation finds the stat', () => {
      expect(first('sp')?.entityName).toBe('Structure points')
      expect(first('ap')?.entityName).toBe('Ability points')
      expect(first('tp')?.entityName).toBe('Crawler Downtime')
    })

    test('a full question finds rules by its key words (r2 H7)', () => {
      const names = search({ query: 'what happens when my mech hits 0 sp', limit: 10 }).map(
        r => r.entityName
      )
      expect(names).toContain('Mech Damage')
    })

    test('a name without its punctuation', () => {
      expect(first('biotitan')?.entityName).toBe('Bio-titan')
    })

    test("a guide's step and a roll table's result are searched", () => {
      const heat = search({ query: 'venting heat' }).find(r => r.entityName === 'Heat')
      expect(heat?.matchedFields).toContain('rules')
      expect(first('nat 20')?.entityName).toBe('Core Mechanic')
      expect(search({ query: 'nailed it' }).map(r => r.entityName)).toContain('Core Mechanic')
    })

    test("prose-only matches put the rules' own kinds first", () => {
      const kinds = search({ query: 'turn order', limit: 3 }).map(r => r.schemaName)
      expect(kinds[0]).toBe('roll-tables')
    })
  })

  describe('searchIn()', () => {
    test('should search within specific schema', () => {
      const systems = searchIn('systems', 'laser')

      expect(systems.length).toBeGreaterThan(0)
      // All results should have system properties
      expect(systems.every(s => 'name' in s)).toBe(true)
    })

    test('should return typed results', () => {
      const systems = searchIn('systems', 'laser')

      // TypeScript should infer correct type
      expect(systems[0]).toHaveProperty('name')
    })

    test('should respect limit option', () => {
      const systems = searchIn('systems', 'a', { limit: 5 })

      expect(systems.length).toBeLessThanOrEqual(5)
    })

    test('is case-insensitive', () => {
      const results = searchIn('systems', 'LASER')

      expect(results.length).toBeGreaterThan(0)
    })
  })

  describe('Search index lazy singleton', () => {
    test('should build index on first search and reuse it', () => {
      // First search triggers index build
      const results1 = search({ query: 'laser', schemas: ['systems'] })
      expect(results1.length).toBeGreaterThan(0)

      // Second search with same schema should reuse index
      const results2 = search({ query: 'laser', schemas: ['systems'] })
      expect(results2.length).toBe(results1.length)

      // Results should be identical (same order, same data)
      expect(results2).toEqual(results1)
    })

    test('should handle searches with different schema filters using same index', () => {
      // Search one schema
      const systems = search({ query: 'laser', schemas: ['systems'] })
      expect(systems.length).toBeGreaterThan(0)

      // Search different schema - index already built, just filtered
      const modules = search({ query: 'targeting', schemas: ['modules'] })
      expect(modules.every(r => r.schemaName === 'modules')).toBe(true)

      // Verify both searches still work correctly
      expect(systems.every(r => r.schemaName === 'systems')).toBe(true)
    })

    test('should produce consistent results across multiple searches', () => {
      // Run the same search multiple times
      const results1 = search({ query: 'damage', limit: 5 })
      const results2 = search({ query: 'damage', limit: 5 })
      const results3 = search({ query: 'damage', limit: 5 })

      // All results should be identical
      expect(results2).toEqual(results1)
      expect(results3).toEqual(results1)
    })
  })

  describe('invalidateSearchIndex()', () => {
    test('returns empty results before data is loaded, hits after preload', async () => {
      // These tests run after the module-level searches have already populated
      // the lazy index. Reset all load state so we can observe the unloaded → loaded
      // transition — this is the real scenario invalidateSearchIndex guards against:
      // an index built before preload() must not survive into the loaded state.
      resetAllForTesting()
      invalidateSearchIndex()

      // With no data loaded, the search index rebuilds from an empty data map → []
      const beforeLoad = search({ query: 'laser', schemas: ['systems'] })
      expect(beforeLoad).toEqual([])

      // Load data — preload() calls invalidateSearchIndex() internally so the stale
      // empty index is cleared and rebuilt from real data on the next search.
      await SalvageUnionReference.preload('all')

      // Now the same query must return real hits, proving the index was rebuilt
      // rather than returning the cached empty result.
      const afterLoad = search({ query: 'laser', schemas: ['systems'] })
      expect(afterLoad.length).toBeGreaterThan(0)
      expect(defined(afterLoad[0]).schemaName).toBe('systems')
    })

    test('clears result cache so a post-invalidation search is never served stale data', async () => {
      // Ensure data is loaded (may already be from the test above)
      await SalvageUnionReference.preload('all')

      // Populate the cache with a known-good result
      const cached = search({ query: 'railgun' })
      expect(cached.length).toBeGreaterThan(0)

      // Invalidate flushes both the index and the result cache
      invalidateSearchIndex()

      // The same query must re-execute against the rebuilt index, not return the
      // old cached value (which would be indistinguishable if cache were not cleared)
      const fresh = search({ query: 'railgun' })
      expect(fresh.length).toBeGreaterThan(0)
      // Verify the rebuilt result is correct, not a cache artifact
      expect(defined(fresh[0]).entityName).toBe(defined(cached[0]).entityName)
      expect(defined(fresh[0]).entityId).toBe(defined(cached[0]).entityId)
    })
  })
})

describe('the thing named, however it is typed (r4 F1)', () => {
  test("a trait with its number finds the trait: 'hot 3'", () => {
    expect(search({ query: 'hot 3', limit: 3 })[0]).toMatchObject({
      entityName: 'Hot',
      schemaName: 'traits'
    })
  })

  test('a trait as printed, its number in brackets, finds the trait (r5 E1)', () => {
    for (const query of ['Hot (3)', 'hot(3)']) {
      expect(search({ query, limit: 3 })[0]).toMatchObject({
        entityName: 'Hot',
        schemaName: 'traits'
      })
    }
  })

  test("an ability's own roll table ranks under the ability", () => {
    const found = search({ query: 'system and software hacker' })
      .filter(result => result.entityName === 'System and Software Hacker')
      .map(result => result.schemaName)
    expect(found.indexOf('abilities')).toBeLessThan(found.indexOf('roll-tables'))
    expect(found).toContain('roll-tables')
  })
})

describe('a question finds the rules term it holds, as the compact index does (r7 E1)', () => {
  test('the term leads the phrase it is in, the rarer first', () => {
    const names = search({ query: 'what happens when my mech overheats' }).map(
      r => `${r.entityName} (${r.schemaName})`
    )
    expect(names.slice(0, 2)).toEqual(['Overheat (traits)', 'Heat Check (keywords)'])
  })
})
