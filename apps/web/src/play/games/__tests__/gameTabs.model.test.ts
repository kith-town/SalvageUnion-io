import { describe, expect, test } from 'bun:test'
import { gameTabPath, parseGameTab } from '../gameTabs.model'

describe('a Campaign page’s tabs', () => {
  test('a ?tab= value names its tab; anything else is Overview', () => {
    expect(parseGameTab('party')).toBe('party')
    expect(parseGameTab('prep')).toBe('prep')
    expect(parseGameTab('wiki')).toBe('wiki')
    expect(parseGameTab('safety')).toBe('safety')
    expect(parseGameTab(undefined)).toBe('overview')
    expect(parseGameTab('sessions')).toBe('overview')
    expect(parseGameTab(3)).toBe('overview')
  })

  test('a link kept from the old names opens the same tab', () => {
    expect(parseGameTab('crew')).toBe('party')
    expect(parseGameTab('table')).toBe('prep')
    expect(parseGameTab('constructor')).toBe('overview')
  })

  test('every tab names itself, so only the open one reads as open', () => {
    expect(gameTabPath('g 1', 'overview')).toBe('/campaigns/g%201?tab=overview')
    expect(gameTabPath('g1', 'party')).toBe('/campaigns/g1?tab=party')
  })
})
