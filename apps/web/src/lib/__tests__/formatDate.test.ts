import { describe, expect, test } from 'bun:test'
import { formatAgo, formatClock, formatDateTime, formatWeek } from '../formatDate'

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
