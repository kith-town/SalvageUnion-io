/**
 * The artwork derivative contract: which widths and which quality the artwork
 * CDN renders from a master, and the URL that names one.
 *
 * The CDN is the `su-lp-assets` R2 bucket on `assets.salvageunion.io`. Each
 * derivative is an object in the bucket, baked from its master by
 * `tools/bake-lp-derivatives.ts` (and on ingest by `upload-lp-assets.ts`);
 * nothing is resized on request, and a WAF rule blocks a direct `/cdn-cgi/`
 * request (ADR-033). The app builds `srcset` candidates with
 * {@link assetDerivativeUrl}. A width the app knew and the bucket did not
 * would be a silent 404, which browsers resolve by quietly falling back to the
 * master: add a width here, then run the bake.
 *
 * ## Why these numbers
 *
 * `CardImage` sizes artwork into 220 CSS px, so 440 covers a 2x display and 880
 * a 4x one. An entity page's hero draws its art up to ~770 CSS px wide once
 * cropped to the ink (`heroImageSizes`), so 1760 keeps it sharp on a 2x
 * display. The masters are print scans (up to 6098x7016), so serving one whole
 * into a 220px slot is a ~28x linear oversample.
 *
 * The quality is named in the URL (`mule-440q80.webp`) because the bare
 * `-440`/`-880` keys are spent: the first ones were baked into the bucket close
 * to lossless, and the edge and every browser hold them `immutable` for a year.
 * A new name is the only way past both.
 */

/** The rendered widths the artwork CDN serves. */
export const ASSET_RENDER_WIDTHS = [440, 880, 1760] as const

/** One of {@link ASSET_RENDER_WIDTHS}. */
export type AssetRenderWidth = (typeof ASSET_RENDER_WIDTHS)[number]

/** The WebP quality every derivative renders at, and the only one a URL may name. */
export const ASSET_RENDER_QUALITY = 80

/** The rendered derivative of a master at one of {@link ASSET_RENDER_WIDTHS}. */
export function assetDerivativeUrl(masterUrl: string, width: AssetRenderWidth): string {
  return masterUrl.replace(/\.webp$/, `-${width}q${ASSET_RENDER_QUALITY}.webp`)
}
