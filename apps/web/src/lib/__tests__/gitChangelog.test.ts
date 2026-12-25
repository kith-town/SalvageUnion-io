import { describe, expect, test } from 'bun:test'
import { readChangelogDays, readChangelogWeeks, whatsNewWords } from '../gitChangelog'

// The parsing is the kit's (`kithtown/astro/changelog`), tested there.
describe('the changelog of this repository’s history', () => {
  test('by the week, each a Monday, its items without their pull request', () => {
    for (const { week, items } of readChangelogWeeks()) {
      expect(new Date(`${week}T00:00:00Z`).getUTCDay()).toBe(1)
      expect(items.length).toBeGreaterThan(0)
      for (const { text } of items) expect(text).not.toMatch(/\(?#\d+\)?\)?$/)
    }
  })

  test('by the day, for the feed', () => {
    for (const { date, items } of readChangelogDays()) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(items.length).toBeGreaterThan(0)
    }
  })
})

describe('a change in a player’s words', () => {
  test('a new title is shown as written', () => {
    expect(whatsNewWords('sheets print in color', 9999)).toBe('sheets print in color')
  })
  test('a listed one is reworded or left out', () => {
    expect(whatsNewWords('a page title’s cut-out is a hole', 2082)).toBe(
      'Fixed page titles in the header'
    )
    expect(whatsNewWords('deploy to staging on merge', 2201)).toBeNull()
  })
  test('an old or unnumbered one is left out unless it is listed', () => {
    expect(whatsNewWords('drop two browser-noise errors', 1726)).toBeNull()
    expect(whatsNewWords('add injury utility functions', undefined)).toBeNull()
  })
})
