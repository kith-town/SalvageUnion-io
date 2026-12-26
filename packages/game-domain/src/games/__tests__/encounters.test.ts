import { describe, expect, test } from 'bun:test'
import { instanceName, numberFirst } from '../encounters'

describe('naming an instance', () => {
  test('a free name is kept, a taken one numbered from 2', () => {
    expect(instanceName('Raider', [])).toBe('Raider')
    expect(instanceName('Raider', ['Raider'])).toBe('Raider 2')
    expect(instanceName('Raider', ['Raider', 'Raider 2'])).toBe('Raider 3')
    // The first, once numbered, still holds the name (r4 D5).
    expect(instanceName('Raider', ['Raider 1'])).toBe('Raider 2')
    expect(instanceName('Raider', ['Raider 1', 'Raider 2'])).toBe('Raider 3')
  })

  test('a second of a kind numbers the first, once', () => {
    const list = [{ name: 'Raider' }, { name: 'Rifle Squad' }, { name: 'Raider 2' }]
    expect(numberFirst(list, 'Raider 2').map(o => o.name)).toEqual([
      'Raider 1',
      'Rifle Squad',
      'Raider 2'
    ])
    // Nothing to number: no bare name, a first already numbered, or a first of its kind.
    expect(numberFirst([{ name: 'Raider 1' }, { name: 'Raider 2' }], 'Raider 2')).toHaveLength(2)
    const numbered = [{ name: 'Raider' }, { name: 'Raider 1' }, { name: 'Raider 2' }]
    expect(numberFirst(numbered, 'Raider 2')).toBe(numbered)
    const alone = [{ name: 'Raider' }]
    expect(numberFirst(alone, 'Raider')).toBe(alone)
    // Two under the bare name: only the first is renamed, so no two share one.
    expect(
      numberFirst([{ name: 'Raider' }, { name: 'Raider' }, { name: 'Raider 2' }], 'Raider 2').map(
        o => o.name
      )
    ).toEqual(['Raider 1', 'Raider', 'Raider 2'])
  })
})
