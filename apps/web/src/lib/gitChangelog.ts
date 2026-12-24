/**
 * The changelog is `main`'s history, read at build time (ADR-041) by the kit's
 * readers. Node-only: the SSR pass calls it for `/changelog` and its feed, and
 * ships only the entries, never this module.
 *
 * A squash title is the entry. Only `feat`, `fix` and `perf` count, and only
 * under the app's scope, `web`, or one it had before it was one app: `srd`
 * (the reference), `cantina` and, before that, `itun` (the builder).
 */

import { fileURLToPath } from 'node:url'
import type { ChangelogEntry, ChangelogWeek } from 'kithtown/astro/changelog'
import {
  readChangelog as readDays,
  readChangelogWeeks as readWeeks
} from 'kithtown/astro/changelog'

const SITE = {
  scopes: ['web', 'srd', 'cantina', 'itun'],
  repo: 'https://github.com/kith-town/SalvageUnion-io'
}

/** The repo this file is in, whatever the build's cwd. */
const HERE = fileURLToPath(new URL('.', import.meta.url))

/** What changed by the week, newest first: the page's. */
export const readChangelogWeeks = (): ChangelogWeek[] => readWeeks(HERE, SITE)

/** What changed by the day, newest first, each item ending on its PR's link: the feed's. */
export const readChangelogDays = (): ChangelogEntry[] => readDays(HERE, SITE)
