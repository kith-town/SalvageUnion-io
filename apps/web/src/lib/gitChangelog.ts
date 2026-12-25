/**
 * The changelog is `main`'s history, read at build time (ADR-041) by the kit's
 * readers. Node-only: the SSR pass calls it for `/changelog` and its feed, and
 * ships only the entries, never this module.
 *
 * A squash title is the entry. Only `feat`, `fix` and `perf` count, and only
 * under the app's scope, `web`, or one it had before it was one app: `srd`
 * (the reference), `cantina` and, before that, `itun` (the builder). Then it is
 * said in a player's words, or left out (`whatsNewWords`).
 */

import { fileURLToPath } from 'node:url'
import type { ChangelogEntry, ChangelogWeek } from 'kithtown/astro/changelog'
import {
  readChangelog as readDays,
  readChangelogWeeks as readWeeks
} from 'kithtown/astro/changelog'
import { WHATS_NEW_SAYS } from '../messages/whats-new'

const SITE = {
  scopes: ['web', 'srd', 'cantina', 'itun'],
  repo: 'https://github.com/kith-town/SalvageUnion-io'
}

/** The repo this file is in, whatever the build's cwd. */
const HERE = fileURLToPath(new URL('.', import.meta.url))

/** The first pull request whose own title is shown without a line in `WHATS_NEW_SAYS`. */
const TITLES_FROM = 2000

/** A change in a player's words, `null` where it says nothing to them. */
export function whatsNewWords(text: string, pr: number | undefined): string | null {
  if (pr === undefined) return null
  const says = WHATS_NEW_SAYS[pr]
  return says === undefined ? (pr >= TITLES_FROM ? text : null) : says
}

/** A day's or week's lines, each ending on its PR's link, in a player's words. */
const inWords = (items: readonly string[]): string[] =>
  items.flatMap(item => {
    const link = / \(\[#(\d+)\]\([^)]+\)\)$/.exec(item)
    if (link === null) return []
    const words = whatsNewWords(item.slice(0, link.index), Number(link[1]))
    return words === null ? [] : [words + link[0]]
  })

/** What changed by the week, newest first: the page's. */
export const readChangelogWeeks = (): ChangelogWeek[] =>
  readWeeks(HERE, SITE)
    .map(week => ({
      ...week,
      added: inWords(week.added),
      fixed: inWords(week.fixed),
      items: week.items.flatMap(item => {
        const text = whatsNewWords(item.text, item.pr)
        return text === null ? [] : [{ ...item, text }]
      })
    }))
    .filter(week => week.items.length > 0)

/** What changed by the day, newest first, each item ending on its PR's link: the feed's. */
export const readChangelogDays = (): ChangelogEntry[] =>
  readDays(HERE, SITE)
    .map(day => ({ ...day, items: inWords(day.items) }))
    .filter(day => day.items.length > 0)
