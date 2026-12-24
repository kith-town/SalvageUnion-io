import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { isCutoutUrl } from 'salvageunion-reference'
import { ease } from '../../design/tokens'
import { cn } from '../../lib/cn'
import {
  CARD_IMAGE_CONTAINER_WIDTH,
  cardImageSizes,
  heroImageSizes,
  plateImageSizes
} from './cardImageSizes'
import { heroArtCrop } from './heroArtCrop'

type CardImageProps = {
  url?: string
  /**
   * Width-constrained candidates, from `getAssetSrcSet`.
   *
   * Optional: a caller with only a URL still renders, it just fetches the
   * master. The `sizes` that pairs with it is set here rather than by the
   * caller, because the width it describes is THIS component's container —
   * a caller cannot know it, and a wrong `sizes` silently picks the wrong
   * candidate rather than failing.
   */
  srcSet?: string
  alt: string
  compact?: boolean
  /**
   * ASIDE mode: the image is a flex-row sibling of the body prose rather than a
   * float, so the text sits centred beside it instead of wrapping around it.
   * Used by cards whose trailing section (`afterExtraContent`) owns the full
   * width beneath — see `ReferenceEntityCard`'s aside lead.
   */
  aside?: boolean
  /**
   * HERO mode: the entity page's line art — the full width of its
   * column, eagerly loaded because it is the page's largest paint, on a paper
   * plate with a hairline frame. Its `sizes` is `heroImageSizes`, which the
   * page's preload must repeat.
   */
  hero?: boolean
  /**
   * With `hero`: the plate's height is capped (the front door's art plate), so
   * its `sizes` is `plateImageSizes`, not the column's.
   */
  plate?: boolean
  /** With `hero`: the art stands bare, with no paper plate or hairline frame (a book's cover). */
  bare?: boolean
  /** With `hero`: the line under the plate that names the art and whose it is. */
  caption?: ReactNode
}

/**
 * CardImage — the entity illustration that the card body floats text around.
 *
 * Read-only by design: there is no upload surface, because no consumer needs
 * one. When one does, it arrives as a deliberate design whose destructive
 * action uses the danger tone, never an ONTOLOGY hue (ruleset §3.3).
 */
/** The artwork fades in once loaded. */
const IMG = {
  display: 'block',
  height: 'auto',
  width: '100%',
  objectFit: 'contain',
  transitionProperty: 'opacity',
  transitionTimingFunction: ease,
  transitionDuration: 'var(--dur-fast)'
} satisfies CSSProperties

export function CardImage({
  url,
  srcSet,
  alt,
  compact,
  aside,
  hero,
  plate,
  bare = false,
  caption
}: CardImageProps) {
  const [showImage, setShowImage] = useState(true)
  // The fade-in is a CLIENT-ONLY enhancement, so it starts already-`loaded` on
  // the server. On the reference site an entity card is rendered by the ZERO-JS static path
  // (`EntityCardStatic`) — it is not an island, so React never mounts over it
  // and neither `onLoad` nor the cached-load effect below can ever run. A
  // server-rendered `opacity: 0` therefore stays 0 forever, and every piece of
  // entity artwork on the site downloads in full and then paints nothing.
  //
  // Diverging from the client's initial state is safe HERE specifically because
  // The reference site's islands mount with `createRoot`, never `hydrateRoot` (see
  // `apps/web/astro/DESIGN.md`), so there is no hydration pass to mismatch.
  const [loaded, setLoaded] = useState(() => typeof window === 'undefined')
  const imgRef = useRef<HTMLImageElement>(null)

  // Reset the fade-in when the image URL changes so a swapped image fades in
  // instead of snapping to full opacity with the previous image's `loaded`
  // state. Adjusting state during render (vs. an effect) re-renders before
  // commit — no flash of the new image at opacity 1, no extra paint.
  const [loadedUrl, setLoadedUrl] = useState(url)
  if (url !== loadedUrl) {
    setLoadedUrl(url)
    setLoaded(false)
  }

  // Catch images that finished loading before React attached its onLoad handler
  // (cached / preloaded) — for those the load event already fired and won't fire
  // again. Run this in an effect (not a ref callback) and defer the state update to
  // a microtask so it lands after the hydration commit instead of mutating state
  // during it, which would desync the server-rendered markup and force a tree
  // regeneration (React #418).
  // biome-ignore lint/correctness/useExhaustiveDependencies: url is an intentional extra dep — the cached-load check must re-run whenever the image URL swaps
  useEffect(() => {
    const node = imgRef.current
    if (node?.complete && node.naturalWidth > 0) {
      queueMicrotask(() => setLoaded(true))
    }
  }, [url])

  if (!url || !showImage) return null

  const containerWidth = compact
    ? CARD_IMAGE_CONTAINER_WIDTH.compact
    : CARD_IMAGE_CONTAINER_WIDTH.normal

  if (hero) {
    // Cropped to the line art where its box is known (`heroArtCrop`): the
    // plate takes the ink's aspect and the canvas's empty margin falls outside.
    const crop = heroArtCrop(url)
    const img = (
      <img
        ref={imgRef}
        src={url}
        srcSet={srcSet}
        sizes={srcSet ? (plate ? plateImageSizes() : heroImageSizes(url)) : undefined}
        alt={alt}
        className={crop ? 'su-entity-hero__img su-entity-hero__img--crop' : 'su-entity-hero__img'}
        style={{ ...crop?.image, opacity: loaded ? 1 : 0 }}
        // The page's hero is its largest paint: ask for it ahead of the
        // stylesheet-discovered fonts and the rest of the art. Only the hero.
        fetchPriority="high"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setShowImage(false)}
      />
    )
    return (
      <figure
        className={cn(
          'su-entity-hero',
          crop && 'su-entity-hero--crop',
          bare && 'su-entity-hero--bare',
          isCutoutUrl(url) && 'su-entity-hero--cutout'
        )}
        style={crop?.frame}
      >
        <div className="su-entity-hero__plate">
          {crop ? <div className="su-entity-hero__window">{img}</div> : img}
        </div>
        {caption && !bare && <figcaption className="su-entity-hero__caption">{caption}</figcaption>}
      </figure>
    )
  }

  return (
    <div
      // The float (or the aside row) waits on the CARD's width, not the
      // viewport's: `.su-ec-art` in `styles/partials/entity-art.css` queries the body.
      className={aside ? 'su-ec-art' : 'su-ec-art su-ec-art--float'}
      style={{ width: containerWidth, maxWidth: '100%', shapeOutside: 'margin-box' }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          ...(loaded ? {} : { minHeight: compact ? 120 : 200 })
        }}
      >
        <img
          ref={imgRef}
          src={url}
          srcSet={srcSet}
          // `sizes` MUST accompany a `w`-descriptor srcset. Without it a browser
          // assumes `100vw` and picks the widest candidate — which is the
          // oversampling this exists to stop, so a missing `sizes` would leave
          // the markup looking fixed while behaving exactly as before.
          //
          // The container is a fixed `containerWidth` capped at `maxWidth:100%`,
          // so it is that width except on a viewport narrower than the card.
          sizes={srcSet ? cardImageSizes(compact) : undefined}
          alt={alt}
          style={{ ...IMG, opacity: loaded ? 1 : 0 }}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setShowImage(false)}
        />
      </div>
    </div>
  )
}
