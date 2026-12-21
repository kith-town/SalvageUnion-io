import { libCopy } from '../messages/lib'

/**
 * The app's one way to write a timestamp: always the viewer's own locale
 * and clock (`undefined`), so every surface reads the same.
 */
const LOCALE = undefined

/** "14:05" — a time of day, for a log line. */
export function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
}

/** A day and a time, for a change-history entry. */
export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })
}

/** A day and a time to the second: a Change Log line, where quick edits read apart. */
export function formatDateTimeSeconds(ts: number): string {
  return new Date(ts).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'medium' })
}

/** Today as a calendar day, `YYYY-MM-DD`, on the viewer's own clock. */
export function todayDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** "Sat 28 Nov" — a calendar day (`YYYY-MM-DD`), which is in nobody's time zone. */
export function formatDay(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date).toLocaleDateString(LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  })
}

/** A week's first day, "7 Dec", which the server counts in UTC. */
export function formatWeek(weekStart: number): string {
  return new Date(weekStart).toLocaleDateString(LOCALE, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  })
}

/** The browser's own words for how long ago, short ("2 min. ago", "yesterday"), made once. */
let relative: Intl.RelativeTimeFormat | null = null
const ago = (): Intl.RelativeTimeFormat => {
  relative ??= new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto', style: 'short' })
  return relative
}

/**
 * How long before `now`: "just now" under a minute, then the viewer's own
 * locale's words ("2 min. ago", "3 hr. ago", "yesterday", "5 days ago").
 * Its `<time>` carries the full date (`FeedTime`).
 */
export function formatAgo(ts: number, now: number): string {
  const minutes = Math.floor((now - ts) / 60_000)
  if (minutes < 1) return libCopy('justNow')
  if (minutes < 60) return ago().format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return ago().format(-hours, 'hour')
  return ago().format(-Math.floor(hours / 24), 'day')
}
