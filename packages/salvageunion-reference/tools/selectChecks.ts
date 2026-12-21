/**
 * The check ids `validate.ts` runs, in run order, kept in their own module so
 * a test can read them without importing the runner, which pulls every check
 * adapter and the data loader into the coverage set on import. `--only=a,b`
 * is the Kith Framework's `selectChecks` (`kithtown`).
 */

/** The ids of every check `validate.ts` runs, in run order. */
export const CHECK_IDS = [
  'ids',
  'duplicate-keys',
  'self-citations',
  'slugs',
  'references',
  'actions',
  'action-backrefs',
  'orphans',
  'content-dupes',
  'play-tags',
  'sources',
  'traits',
  'parity',
] as const

export type CheckId = (typeof CHECK_IDS)[number]
