import { SRD_SITE_URL } from 'salvageunion-reference'

/**
 * Where this build is served, and every absolute link to a page of it:
 * production's origin (`site.ts`), or staging's, which
 * `tools/workers-builds.ts` passes as `VITE_SITE_ORIGIN` (the dev server sets its
 * own, `astro.config.ts`). Canonicals, `og:` tags, the
 * Discord Component Embed, structured data, the sitemap and llms.txt all follow
 * it, so staging names only itself. Staging answers `noindex`, so its
 * canonicals are never indexed.
 *
 * A module of its own, with nothing of the page in it: the Worker reads it too.
 */
export const SITE_URL: string = (import.meta.env.VITE_SITE_ORIGIN || SRD_SITE_URL).replace(
  /\/+$/,
  ''
)
