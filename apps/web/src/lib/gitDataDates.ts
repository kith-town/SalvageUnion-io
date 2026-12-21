/**
 * When a schema's game data last changed, read from git at build time, for a
 * page's `dateModified` and its sitemap `<lastmod>`. Node-only, as
 * `gitChangelog.ts`: the SSR pass and the sitemap call it, and only the date
 * ships.
 *
 * The date is the newest commit touching the schema's data file
 * (`packages/salvageunion-reference/data/<schema>.json`), the actions every
 * entity's rules may print (`actions.json`) or the rulings the reference
 * lays over the data (`lib/dataRulings.ts`). It is never invented: in a
 * shallow clone (CI checks out two commits; the deploy deepens its own,
 * `tools/workers-builds.ts`), or where git fails, there is no date, and the
 * page and sitemap say none.
 */

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REFERENCE = 'packages/salvageunion-reference'
/** What every entity page reads beside its own schema's file. */
const SHARED = [`${REFERENCE}/data/actions.json`, `${REFERENCE}/lib/dataRulings.ts`]

const CWD = fileURLToPath(new URL('.', import.meta.url))

function git(args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: CWD, encoding: 'utf8' }).trim()
  } catch {
    return null
  }
}

let shallow: boolean | undefined
const dates = new Map<string, string | undefined>()

/**
 * The ISO 8601 date a schema's data last changed (`chassis`), or undefined
 * where history cannot say. Read once per schema.
 */
export function dataModifiedFor(schemaId: string): string | undefined {
  if (dates.has(schemaId)) return dates.get(schemaId)
  shallow ??= git(['rev-parse', '--is-shallow-repository']) !== 'false'
  const file = `${REFERENCE}/data/${schemaId}.json`
  const tracked = !shallow && git(['ls-files', '--', `:(top)${file}`])
  const date = tracked
    ? git(['log', '-1', '--format=%cI', '--', ...[file, ...SHARED].map(p => `:(top)${p}`)]) ||
      undefined
    : undefined
  dates.set(schemaId, date)
  return date
}
