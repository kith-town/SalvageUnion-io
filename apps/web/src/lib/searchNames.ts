/**
 * The search index's names alone (`/search-names.json`, r8 G1): what the first
 * search on a slow line matches while the whole index (`/search-index.json`,
 * its prose and its row models) is still on its way. A row is a tuple, so the
 * file stays a few kilobytes: its name, its kind, its slug, and a pattern's or
 * rule's own page and kind where it has one, and a Reference section's book title.
 */
import type { CompactSearchEntry } from './searchIndexTypes'

/** `[name, schemaName, slug, page?, kind?, alsoNamed?]`. */
export type SearchNameRow =
  | [string, CompactSearchEntry['schemaName'], string]
  | [string, CompactSearchEntry['schemaName'], string, string, string]
  | [string, CompactSearchEntry['schemaName'], string, string, string, string]

/** The index cut to its names. */
export function searchNames(entries: readonly CompactSearchEntry[]): SearchNameRow[] {
  return entries.map(({ name, schemaName, slug, pattern, alsoNamed }) => {
    if (!pattern) return [name, schemaName, slug]
    const { href, kind } = pattern
    return alsoNamed
      ? [name, schemaName, slug, href, kind, alsoNamed]
      : [name, schemaName, slug, href, kind]
  })
}

/**
 * The names as entries the matcher reads: each one's text is its name alone,
 * so only a name matches, and it carries no model (its result is a plain line).
 */
export function namesIndex(rows: readonly SearchNameRow[]): CompactSearchEntry[] {
  return rows.map(([name, schemaName, slug, href, kind, alsoNamed]) => ({
    id: `${schemaName}:${slug}:${href ?? ''}`,
    name,
    slug,
    schemaName,
    schemaTitle: schemaName,
    text: [name, alsoNamed ?? ''].join(' ').trim().toLowerCase(),
    ...(alsoNamed ? { alsoNamed } : {}),
    ...(href && kind ? { pattern: { href, kind } } : {})
  }))
}
