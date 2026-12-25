/**
 * URL derivation for the two hosts the dataset addresses: the artwork CDN
 * (`assets.salvageunion.io`) and the public reference site
 * (`salvageunion.io`).
 *
 * Both bases live here for the same reason: an entity's artwork URL and its
 * reference-site page are DERIVED from the dataset (schema name + slug), so
 * the grammar belongs with the dataset rather than being retyped by every
 * surface that links out.
 *
 * The package barrel (`lib/index.ts`) re-exports, by name, only what
 * consumers import.
 */

import { SRD_SITE_URL } from './origin'
import type { RefMetaEntity } from './schemas/index'
import { getEntitySlug } from './slug'

/**
 * Base URL of the artwork CDN — the `su-lp-assets` R2 bucket's custom domain,
 * whose zone rules render the derivatives (`assetDerivatives.ts`). Asset URLs are derived from this base plus the
 * entity's schema name and slug; see getAssetUrl().
 */

const ASSET_BASE_URL = 'https://assets.salvageunion.io'

/**
 * Derive an entity's asset URL from its schema name and slug.
 *
 * Artwork is unified on WebP, so the whole URL is inferred:
 * `{ASSET_BASE_URL}/{schemaName}/{slug}.webp`. The boolean `hasArtwork` flag
 * marks which entities have artwork; the slug matches `getEntitySlug`, so the
 * artwork path lines up with the entity's canonical reference path.
 *
 * @param entity - The entity to derive from (must carry a stamped `schemaName`)
 * @returns The asset URL, or undefined if the entity has no artwork
 */

export function getAssetUrl(entity: RefMetaEntity): string | undefined {
  if (!('hasArtwork' in entity) || entity.hasArtwork !== true) {
    return undefined
  }
  if (!('schemaName' in entity) || typeof entity.schemaName !== 'string') {
    return undefined
  }
  return assetUrl(`${entity.schemaName}/${getEntitySlug(entity)}.webp`)
}

/** The schemas whose every artwork also has a cut-out (`cutouts/<schema>/<slug>.webp`). */
const CUTOUT_SCHEMAS: ReadonlySet<string> = new Set(['classes'])

/**
 * An entity's artwork cut out of its white page, on a transparent ground, for
 * art that stands on a colour: a class's portrait. It has the artwork's own
 * canvas, so a box measured on one holds on the other.
 *
 * @param entity - The entity to derive from (must carry a stamped `schemaName`)
 * @returns The cut-out's URL, or undefined if its art has none
 */
export function getCutoutUrl(entity: RefMetaEntity): string | undefined {
  const url = getAssetUrl(entity)
  const key = url?.slice(ASSET_BASE_URL.length + 1)
  const schema = key?.split('/')[0]
  return schema && CUTOUT_SCHEMAS.has(schema) ? assetUrl(`cutouts/${key}`) : undefined
}

/**
 * The art to draw for an entity: its cut-out where it has one, else its artwork.
 * {@link isCutoutUrl} tells which, for a surface that prints line art on paper.
 */
export function getArtUrl(entity: RefMetaEntity): string | undefined {
  return getCutoutUrl(entity) ?? getAssetUrl(entity)
}

/** Whether an artwork URL (or a derivative's) is a cut-out's. */
export function isCutoutUrl(url: string): boolean {
  return url.startsWith(`${ASSET_BASE_URL}/cutouts/`)
}

/**
 * The artwork CDN URL for one object key — the same base {@link getAssetUrl}
 * derives from, for artwork that is not a reference entity's (the Starter
 * Set crew's portraits live under `starter-set/`).
 *
 * @param path - The object key, without a leading slash
 * @returns The asset URL
 */
export function assetUrl(path: string): string {
  return `${ASSET_BASE_URL}/${path}`
}

/**
 * The reference site's ROOT-RELATIVE path for one entity's page.
 *
 * This is the site's route grammar (`/{schemaName}/{slug}` — it matches the
 * the reference site's `getStaticPaths`), expressed once. The pages once lived under
 * `/schema/{schemaName}/item/{slug}`; the reference site's Worker 301s that tree here, and
 * `/schema/*` now names only the JSON API, whose paths are not this grammar.
 * The reference site itself wants the relative form (it is that origin); anything
 * linking in from outside prefixes {@link SRD_SITE_URL} via {@link srdEntityUrl}.
 *
 * Takes the SLUG rather than the entity, because callers arrive with either —
 * a resolved entity (slug it with `getEntitySlug`) or a bare name already run
 * through `nameToSlug` (the bot's trait/table/drone links).
 *
 * @param schemaName - The entity's schema id (e.g. `'chassis'`)
 * @param slug - The entity's slug
 * @returns The root-relative page path
 */

export function srdEntityPath(schemaName: string, slug: string): string {
  return `${srdSchemaPath(schemaName)}/${slug}`
}

/**
 * The reference site's ROOT-RELATIVE path for one schema's LISTING page.
 *
 * The other half of the route grammar, and it exists for the same reason
 * {@link srdEntityPath} does. Both are written WITHOUT a trailing slash; the reference site
 * emits directory-style output and appends the slash itself
 * (`apps/web/src/lib/entityHref.ts`), and so do the absolute URLs below, which
 * link in from outside. The slash is how the page is served, not part of the
 * grammar.
 *
 * Keep this the only place either shape is spelled. Directory-style output
 * redirects an un-slashed form rather than 404ing, so a second spelling would
 * cost a hop on every bot and the app deep link and split the canonical URL in
 * two, without ever failing.
 *
 * @param schemaName - The entity's schema id (e.g. `'chassis'`)
 * @returns The root-relative listing path
 */
export function srdSchemaPath(schemaName: string): string {
  return `/${schemaName}`
}

/**
 * The reference site's ABSOLUTE URL for one schema's listing page —
 * {@link SRD_SITE_URL} + {@link srdSchemaPath}, with the trailing slash the
 * site serves the page at, so a link from outside (the bot) lands in one
 * request rather than through the asset server's 307.
 *
 * @param schemaName - The entity's schema id (e.g. `'chassis'`)
 * @returns The absolute listing URL
 */
export function srdSchemaUrl(schemaName: string): string {
  return `${SRD_SITE_URL}${srdSchemaPath(schemaName)}/`
}

/**
 * The reference site's ABSOLUTE URL for one entity's page —
 * {@link SRD_SITE_URL} + {@link srdEntityPath}, with its trailing slash, as
 * {@link srdSchemaUrl}.
 *
 * @param schemaName - The entity's schema id (e.g. `'chassis'`)
 * @param slug - The entity's slug
 * @returns The absolute page URL
 */

export function srdEntityUrl(schemaName: string, slug: string): string {
  return `${SRD_SITE_URL}${srdEntityPath(schemaName, slug)}/`
}
