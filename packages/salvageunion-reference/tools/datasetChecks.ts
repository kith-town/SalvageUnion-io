/**
 * The dataset checks the Kith Framework runs for every game (`kithtown`: ids, duplicate keys,
 * self-citations, slugs), set up for Salvage Union's data. `tools/validate.ts` runs them with the
 * checks that are Salvage Union's own.
 *
 * - ids: every `id` at any depth is a UUIDv4 (except `catalog-categories.json`, whose short
 *   semantic ids are by design) and unique within its file and across files.
 * - duplicate keys: a key spelled twice in one object. `JSON.parse` keeps the last and says
 *   nothing, so a chassis re-cited to a new page while its old `"page"` stayed further down read
 *   the old page everywhere. Only the raw text shows it.
 * - self-citations: an `additionalSources` entry that repeats the citation it sits beside.
 * - slugs: two entities of one file whose names slug alike (`nameToSlug`) shadow each other: only
 *   the first keeps its page, JSON endpoint, og-image and bot lookups. A pattern's former slugs
 *   (ADR-043) still answer in its schema, so they count too. Different files never collide.
 */

import type { Diagnostic } from 'kithtown'
import {
  findDuplicateIds,
  findDuplicateKeys,
  findSelfCitations,
  findSlugCollisions,
} from 'kithtown'
import { nameToSlug } from '../lib/nameToSlug'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Whether an id is a UUIDv4, the id every row carries. */
export const isUuidV4 = (id: string): boolean => UUID_V4.test(id)

/** Files whose ids are documented short slugs ("pilot", "mech"): unique, but not UUIDs. */
const SLUG_ID_FILES = ['catalog-categories.json']

type Data = Readonly<Record<string, readonly unknown[]>>

type Named = { name?: unknown; source?: unknown; page?: unknown; patterns?: unknown }

/** Every slug a row answers to: its name's, and each of its patterns' former slugs. */
export function slugsOf(row: unknown): string[] {
  const { name, patterns } = (row ?? {}) as Named
  if (typeof name !== 'string' || name === '') return []
  const former = Array.isArray(patterns)
    ? patterns.flatMap((pattern: { formerSlugs?: unknown }) =>
        Array.isArray(pattern.formerSlugs)
          ? pattern.formerSlugs.filter((slug): slug is string => typeof slug === 'string')
          : []
      )
    : []
  return [nameToSlug(name), ...former]
}

/** A row as a slug collision names it: `"Name" (Book p.N)`. */
function labelOf(row: unknown): string {
  const { name, source, page } = (row ?? {}) as Named
  const where = typeof source === 'string' ? ` (${source}${page ? ` p.${page}` : ''})` : ''
  return `"${String(name)}"${where}`
}

export const idsCheck = (data: Data): Diagnostic[] =>
  findDuplicateIds(data, { format: isUuidV4, formatExempt: SLUG_ID_FILES })

/**
 * A slug one row answers to twice: a pattern's former slug that is the row's own, or two former
 * slugs alike. The kit counts each row's slugs once, so it cannot see these.
 */
function slugsRepeatedInRow(data: Data): Diagnostic[] {
  return Object.entries(data).flatMap(([file, rows]) =>
    rows.flatMap((row, index) => {
      const seen = new Set<string>()
      const repeated = new Set<string>()
      for (const slug of slugsOf(row)) (seen.has(slug) ? repeated : seen).add(slug)
      return [...repeated].map((slug) => ({
        check: 'slugs',
        file,
        path: `[${index}]`,
        message: `${labelOf(row)} answers to the slug "${slug}" twice (its name or a pattern's former slugs)`,
      }))
    })
  )
}

export const slugsCheck = (data: Data): Diagnostic[] =>
  [...findSlugCollisions(data, { slugsOf, labelOf }), ...slugsRepeatedInRow(data)].map((d) => ({
    ...d,
    message: `${d.message}: disambiguate the names so every entity keeps a reachable URL`,
  }))

export const selfCitationsCheck = (data: Data): Diagnostic[] =>
  findSelfCitations(data).map((d) => ({
    ...d,
    message: `${d.message}: remove the entry, and the array if it is left empty`,
  }))

/** Duplicate keys in each data file's raw text, `[file name, text]`. */
export const duplicateKeysCheck = (files: readonly (readonly [string, string])[]): Diagnostic[] =>
  files.flatMap(([file, text]) =>
    findDuplicateKeys(text, file).map((d) => ({
      ...d,
      path: d.path || '(root)',
      message: `${d.message}: delete the stale one`,
    }))
  )
