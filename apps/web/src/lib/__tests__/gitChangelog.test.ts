import { describe, expect, test } from 'bun:test'
import { readChangelogDays, readChangelogWeeks } from '../gitChangelog'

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
