/**
 * The changelog is `main`'s history, read at build time (ADR-041). Node-only:
 * the SSR pass calls it for `/changelog` and ships only the entries, never
 * this module.
 *
 * A squash title is the entry. Only `feat`, `fix` and `perf` count, and only
 * under the app's scope, `web`, or one it had before it was one app: `srd`
 * (the reference), `cantina` and, before that, `itun` (the builder). A title
 * may name several (`feat(cantina,srd): …`) and is still one item; an
 * unscoped title, or another workspace's (`bot`), is not the app's.
 */

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { ChangelogEntry, ChangelogItem } from '../reference/Changelog'

const REPO = 'https://github.com/kith-town/SalvageUnion-io'
/** The app's scope, then the ones its history used. */
const SCOPES: readonly string[] = ['web', 'srd', 'cantina', 'itun']
const SUBJECT = /^(feat|fix|perf)\(([a-z0-9./-]+(?:,[a-z0-9./-]+)*)\)!?: (.+?)(?: \(#(\d+)\))?$/

/**
 * `log` is `git log --format=%ad%x09%s --date=short` output, newest first.
 *
 * `%ad` is the author date, which a squash keeps from the branch, so history
 * order is not date order: a day can come back after an older one. Each day is
 * one entry wherever its commits fall, and the entries run newest day first.
 */
export function changelogFromLog(log: string): ChangelogEntry[] {
  const byDate = new Map<string, ChangelogEntry>()
  for (const line of log.split('\n')) {
    const [date, subject] = line.split('\t')
    const match = subject?.match(SUBJECT)
    if (!date || !match?.[2]?.split(',').some(s => SCOPES.includes(s))) continue
    const text = match[3] ?? ''
    const pr = match[4]
    const item: ChangelogItem = {
      kind: match[1] === 'feat' ? 'new' : 'fixed',
      text: text.charAt(0).toUpperCase() + text.slice(1),
      ...(pr ? { pr: { label: `#${pr}`, href: `${REPO}/pull/${pr}` } } : {})
    }
    const day = byDate.get(date)
    if (day) day.items.push(item)
    else byDate.set(date, { date, items: [item] })
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))
}

/** One entry per day on `main`'s first-parent history, newest first. */
export function readChangelog(): ChangelogEntry[] {
  const log = execFileSync(
    'git',
    ['log', '--first-parent', '--date=short', '--format=%ad%x09%s', 'HEAD'],
    // The repo this file is in, whatever the build's cwd.
    { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8', maxBuffer: 64 << 20 }
  )
  return changelogFromLog(log)
}
