/**
 * Equivalence proof for `BaseModel.getByName` / `getBySlug`.
 *
 * These two indexes replaced ~20 linear `.find((e) => e.name === …)` scans, so
 * the bar is not "the indexes work" but "the indexes return the SAME row the
 * scan returned" — for every key in the real dataset, for absent keys, and for
 * the duplicate-name case where `Array.prototype.find` picks the first row.
 *
 * The disjointness test at the bottom is load-bearing for the callers that
 * collapsed `find((e) => e.id === ref || e.name === ref)` into
 * `getById(ref) ?? getByName(ref)`: the OR-scan answers with whichever row
 * comes FIRST in data order regardless of which field matched, while the
 * indexes consult ids before names. Those two orders can only disagree if some
 * id is also some other row's name or slug — which the dataset never does.
 */
import { describe, expect, test } from 'bun:test'
import type { ModelWithMetadata } from '../BaseModel'
import { BaseModel } from '../BaseModel'
import { SCHEMA_REGISTRY } from '../generated/schemaRegistry.generated'
import { SalvageUnionReference } from '../index'
import { nameToSlug } from '../nameToSlug'
import { malformed } from '../testing'

type Compact = { id?: string; name?: string }

const allModels = (): Array<[string, ModelWithMetadata<Compact>]> =>
  Object.entries(SCHEMA_REGISTRY).map(([schemaId, { model: propName }]) => [
    schemaId,
    (SalvageUnionReference as unknown as Record<string, ModelWithMetadata<Compact>>)[
      propName
    ] as ModelWithMetadata<Compact>
  ])

describe('BaseModel name/slug indexes', () => {
  test('getByName answers exactly what a linear name scan answers, for every name in every schema', () => {
    let checked = 0
    for (const [schemaId, model] of allModels()) {
      const rows = model.all()
      for (const row of rows) {
        if (typeof row.name !== 'string') continue
        const viaScan = rows.find(r => r.name === row.name)
        const viaIndex = model.getByName(row.name)
        expect(viaIndex, `${schemaId} / ${row.name}`).toBe(viaScan)
        checked++
      }
    }
    // Guard against the whole loop silently doing nothing.
    expect(checked).toBeGreaterThan(500)
  })

  test('getBySlug answers exactly what a linear slug scan answers, for every name in every schema', () => {
    let checked = 0
    for (const [schemaId, model] of allModels()) {
      const rows = model.all()
      for (const row of rows) {
        if (typeof row.name !== 'string' || row.name === '') continue
        const slug = nameToSlug(row.name)
        const viaScan = rows.find(r => typeof r.name === 'string' && nameToSlug(r.name) === slug)
        const viaIndex = model.getBySlug(slug)
        expect(viaIndex, `${schemaId} / ${slug}`).toBe(viaScan)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(500)
  })

  test('absent keys return undefined, not a stale or nearest match', () => {
    const model = SalvageUnionReference.Chassis
    expect(model.getByName('no such chassis name')).toBeUndefined()
    expect(model.getBySlug('no-such-chassis-slug')).toBeUndefined()
    expect(model.getByName('')).toBeUndefined()
    expect(model.getBySlug('')).toBeUndefined()
  })

  test('duplicate names resolve to the FIRST row, like Array.prototype.find', () => {
    const rows = [
      { id: 'a', name: 'Repeated' },
      { id: 'b', name: 'Repeated' },
      { id: 'c', name: 'Unique' }
    ]
    const model = new BaseModel(rows, 'test', 'Test')
    expect(model.getByName('Repeated')?.id).toBe('a')
    expect(model.getBySlug('repeated')?.id).toBe('a')
    expect(model.getByName('Unique')?.id).toBe('c')
    // Identity against the model's own rows, not `rows`: the model stamps
    // `schemaName` on a shallow copy and never mutates what it was given.
    // biome-ignore lint/plugin/noModelFindByKey: the linear scan is the reference the index is proven against
    expect(model.getByName('Repeated')).toBe(model.all().find(r => r.name === 'Repeated'))
    expect(rows[0]).not.toHaveProperty('schemaName')
  })

  test('rows with no name, a non-string name, or an empty name are not addressable', () => {
    const model = new BaseModel(
      [
        { id: 'a' },
        { id: 'b', name: malformed<string>(42) },
        { id: 'c', name: '' },
        { id: 'd', name: 'Real' }
      ],
      'test',
      'Test'
    )
    expect(model.getByName('42')).toBeUndefined()
    // An empty name is indexed by exact name (matching `find(r => r.name === '')`)
    // but never claims the empty SLUG key, matching the old `!item.name` skip.
    expect(model.getByName('')?.id).toBe('c')
    expect(model.getBySlug('')).toBeUndefined()
    expect(model.getByName('Real')?.id).toBe('d')
  })

  /**
   * The callers that collapsed `find((e) => e.id === ref || e.name === ref)`
   * into `getById(ref) ?? getByName(ref)` (pilot class refs) changed WHICH row
   * wins a key that more than one row can answer for: the scan answered with
   * whichever row came first in data order regardless of which field matched,
   * the indexes consult ids first.
   *
   * This asserts the two agree for every key of every schema, which is the
   * property those call sites actually rely on. (A blanket "ids are UUIDs, so
   * the key spaces are disjoint" claim is FALSE here — `catalog-categories`
   * ids are words like `pilot` and `guides` — hence checking the resolution
   * outcome rather than the premise.)
   */
  test('id-then-name resolves identically to one combined first-writer-wins map', () => {
    let checkedKeys = 0
    for (const [schemaId, model] of allModels()) {
      // The scan: one map, id then name per row, in data order, first writer
      // wins.
      const combined = new Map<string, Compact>()
      const claim = (key: string, row: Compact) => {
        if (!combined.has(key)) combined.set(key, row)
      }
      for (const row of model.all()) {
        if (typeof row.id === 'string') claim(row.id, row)
        if (typeof row.name === 'string') claim(row.name, row)
      }

      for (const key of combined.keys()) {
        const viaIndexes = model.getById(key) ?? model.getByName(key)
        expect(viaIndexes, `${schemaId} / ${key}`).toBe(combined.get(key) as never)
        checkedKeys++
      }
    }
    expect(checkedKeys).toBeGreaterThan(1000)
  })
})

/**
 * `SalvageUnionReference.getByNameIn` is the schema-id-addressed sibling of
 * `get` (by id) and `findEntityBySlug` (by slug). Before it existed, a caller
 * holding only a schema id had NO indexed option and reached for
 * `findIn(schema, (e) => e.name === x)` — the scan the package's own CLAUDE.md
 * bans. It must answer exactly what that predicate answered.
 */
describe('SalvageUnionReference.getByNameIn', () => {
  test('returns the same row as findIn with a name predicate, for every schema', () => {
    let checked = 0
    for (const [schemaId, model] of allModels()) {
      for (const row of model.all()) {
        if (typeof row.name !== 'string' || row.name === '') continue
        const viaIndex = SalvageUnionReference.getByNameIn(
          schemaId as Parameters<typeof SalvageUnionReference.getByNameIn>[0],
          row.name
        )
        const viaScan = SalvageUnionReference.findIn(
          schemaId as Parameters<typeof SalvageUnionReference.findIn>[0],
          e => (e as Compact).name === row.name
        )
        expect(viaIndex, `${schemaId} / ${row.name}`).toBe(viaScan as never)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(500)
  })

  test('returns undefined for an absent name', () => {
    expect(SalvageUnionReference.getByNameIn('chassis', 'No Such Chassis XYZ')).toBeUndefined()
  })
})
