import { widthAtLeast } from '../../design/tokens'
import { heroArtZoom } from './heroArtCrop'

/**
 * The rendered width of the entity-illustration slot, and the `sizes` that
 * describes it.
 *
 * ## Why this is its own module
 *
 * It lives beside `CardImage` rather than inside it because the reference site's item pages
 * need the `sizes` string for their `rel="preload"`, and exporting anything
 * from `CardImage.tsx` through the barrel would make `CardImage` itself a
 * public component. `CardImage` is deliberately internal; a pure string helper
 * is not a reason to change that.
 *
 * ## Why the preload needs the same string
 *
 * A `rel="preload"` for a responsive image participates in candidate selection.
 * If its `imagesizes` disagrees with the `<img>`'s `sizes`, it selects a
 * DIFFERENT candidate and the page downloads both files. That is not
 * hypothetical — measured on the built page, the `<img>` correctly took the
 * 30,588 B 440w derivative while a bare `href` preload pulled the 446,622 B
 * master alongside it. One definition, two consumers.
 */

/** The rendered width of the illustration slot, by density. */
export const CARD_IMAGE_CONTAINER_WIDTH = { normal: '220px', compact: '180px' } as const

/**
 * The `sizes` that belongs with `getAssetSrcSet`, for a given density.
 *
 * The container is a fixed width capped at `maxWidth: 100%`, so it is that
 * width except on a viewport narrower than the card itself.
 */
export function cardImageSizes(compact?: boolean): string {
  const width = compact ? CARD_IMAGE_CONTAINER_WIDTH.compact : CARD_IMAGE_CONTAINER_WIDTH.normal
  return `(width >= ${width}) ${width}, 100vw`
}

/** A `sizes` of `width` from `lg`, the viewport's width below it. */
const fromLg = (width: string) => [`${widthAtLeast('lg')} ${width}`, '100vw'].join(', ')

/**
 * The `sizes` of the entity page's HERO art (`CardImage hero`): half
 * of the page's 1200px measure beside the stat column from `lg`, the full
 * width of the column under it. A cropped hero (`heroArtCrop`) draws its
 * image wider than its window by the crop's zoom, so it asks for that much
 * more: art is never drawn wider than the file the browser chose. The
 * reference site's item pages preload with it, from the same URL.
 */
export function heroImageSizes(url?: string): string {
  const zoom = heroArtZoom(url)
  if (zoom === 1) return fromLg('560px')
  return [`${widthAtLeast('lg')} ${Math.round(560 * zoom)}px`, `${Math.round(100 * zoom)}vw`].join(
    ', '
  )
}

/**
 * The `sizes` of a door tile's art (`StartHere`): a third of the page's
 * measure from `lg`, the column's width below.
 */
export function tileImageSizes(): string {
  return fromLg('24rem')
}
