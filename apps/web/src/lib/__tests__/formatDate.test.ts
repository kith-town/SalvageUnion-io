import { describe, expect, test } from 'bun:test'
import {
  formatAgo,
  formatClock,
  formatDateTime,
  formatDayHeading,
  formatTime,
  formatWeek
} from '../formatDate'

const TS = Date.UTC(2026, 9, 14, 13, 5)

describe('formatDate', () => {
  test('every format follows the viewer locale', () => {
    const at = new Date(TS)
    expect(formatClock(TS)).toBe(
      at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    )
    expect(formatDateTime(TS)).toBe(
      at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    )
  })

  test('a day’s heading is Today, Yesterday, then the day, with its year once that has passed', () => {
    const at = (year: number, month: number, day: number, hour: number) =>
      new Date(year, month, day, hour).getTime()
    const now = at(2026, 0, 2, 0)
    expect(formatDayHeading(now, now)).toBe('Today')
    // Yesterday by the calendar, not by 24 hours, and across the new year.
    expect(formatDayHeading(at(2026, 0, 1, 1), now)).toBe('Yesterday')
    const older = at(2025, 11, 20, 12)
    expect(formatDayHeading(older, at(2025, 11, 24, 9))).toBe(
      new Date(older).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric'
      })
    )
    expect(formatDayHeading(older, now)).toContain('2025')
    expect(formatTime(TS)).toBe(new Date(TS).toLocaleTimeString(undefined, { timeStyle: 'short' }))
  })

  test('ago says when, in the viewer’s own locale’s words', () => {
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' })
    expect(formatAgo(0, 30_000)).toBe('just now')
    expect(formatAgo(0, 2 * 60_000)).toBe(rtf.format(-2, 'minute'))
    expect(formatAgo(0, 3 * 60 * 60_000)).toBe(rtf.format(-3, 'hour'))
    expect(formatAgo(0, 25 * 60 * 60_000)).toBe(rtf.format(-1, 'day'))
    expect(formatAgo(0, 49 * 60 * 60_000)).toBe(rtf.format(-2, 'day'))
  })

  test('a week is the UTC day it starts on', () => {
    expect(formatWeek(Date.UTC(2026, 11, 7))).toBe(
      new Date(Date.UTC(2026, 11, 7)).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC'
      })
    )
  })
})
