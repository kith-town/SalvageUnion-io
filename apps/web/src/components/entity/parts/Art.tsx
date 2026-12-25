import { useState } from 'react'
import type { EntityArt } from 'salvageunion-reference'
import { assetSrcSetFor } from '../../compositions/assetSrcSet'
import { cutoutBand } from './paint'

/** A thumbnail: the 440 rendition covers it at any density. */
const SIZES = '5rem'

/**
 * ART (E10) — a Compact's art: the entity's image in its own paper window at the
 * head's left, the band on all four sides of it, centred on the row, apart
 * from the name's cut-out (`Head`'s `art`). Shown by room, not by prop: the
 * window appears only once the row is 18rem wide (`.su-entity-compact__art`'s
 * container query). A cut-out stands on its tone in place of the paper: part of
 * the band, or a chip of the tone in a row with no band. An entity without art
 * has none, and neither has one whose
 * image will not load: no near-blank tile in its place (RR6-07).
 */
export function Art({ art, tone }: { art: EntityArt; tone: string }) {
  const [failed, setFailed] = useState(false)
  if (art.kind === 'none' || failed) return null
  return (
    <span className="su-entity-compact__art" {...cutoutBand(art.url, tone)}>
      <img
        src={art.url}
        srcSet={assetSrcSetFor(art.url)}
        sizes={SIZES}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  )
}
