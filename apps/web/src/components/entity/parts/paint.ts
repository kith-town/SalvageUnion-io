/**
 * How a form PAINTS its band from the model's tone token (E12): the token as
 * `--color-<tone>`, the foreground that passes contrast on the band actually
 * painted, and the speckle when the surface wears it.
 *
 * The form passes the token: a "have" entity's own tone, an ability's tier
 * tone in a Compact, `ink` for any other "do" entity. A damaged entity dulls that
 * band toward grey (`dullBand`): still its colour, at a distance. A destroyed
 * one is grey, whatever its tone.
 */

import type { CSSProperties } from 'react'
import { isCutoutUrl } from 'salvageunion-reference'
import { BAND_FOREGROUND, foregroundOn } from '../../../design/contrast'
import type { Down } from '../../referenceEntity/card/cardChrome'
import { downBand } from '../../referenceEntity/card/cardChrome'
import type { CardGrain } from '../../referenceEntity/card/cardGrain'
import { textBand } from '../../referenceEntity/referenceEntityHelpers'

export type Paint = {
  background: string
  color: string
  grain?: CardGrain
  /** An ink band (a thing you do): its stamps go inverse. */
  ink: boolean
}

/**
 * A list on a Reference page: its head and stripes wear the page's own colour
 * (R44, `wallPaint.ts`), so a Systems list is green though each System's level
 * is blue; on a page with no colour, its rows'.
 */
export function pageBandPaint(tone: string, surface: { texture: boolean }): Paint {
  const own = paintFor(tone, surface)
  return {
    ...own,
    background: `var(--tone-band, ${own.background})`,
    color: `var(--on-tone-band, ${own.color})`
  }
}

/**
 * The frame's colour, the band's (R38): `--su-band` on the frame, read by its
 * border after `--su-compact-frame` (a tree's tier, a pattern's colour). With
 * no band (`initial`), the frame keeps the subtle ink-40 and never inherits an
 * outer frame's band.
 */
export const bandFrame = (band: string | undefined): CSSProperties =>
  ({ '--su-band': band ?? 'initial' }) as CSSProperties

/** A band whose name's cut-out is a hole: its paint, for the hole to draw round itself. */
export const holeBand = (band: string): CSSProperties => ({ '--su-strip': band }) as CSSProperties

/**
 * A tile's art place for a cut-out, in place of the paper line art is printed
 * on: the tone's wall (deep in the dark look), or the band where it has none.
 */
export function cutoutPlace(url: string, tone: string, band: string) {
  if (!isCutoutUrl(url)) return {}
  return { 'data-cutout': '', style: { backgroundColor: `var(--color-wall-${tone}, ${band})` } }
}

/** A thumbnail's place for a cut-out: its tone, bright in both looks, so a figure this small still reads. */
export function cutoutBand(url: string, tone: string) {
  if (!isCutoutUrl(url)) return {}
  return { 'data-cutout': '', style: { backgroundColor: `var(--color-${tone})` } }
}

export function paintFor(
  tone: string,
  { down, texture }: { down?: Down; texture: boolean }
): Paint {
  const ink = tone === 'ink'
  // A tone that carries neither foreground at 4.5:1 paints its deeper text
  // band (ruleset §3.8): crawler pink becomes the crawler band.
  const band = ink
    ? 'var(--color-stamp)'
    : (textBand(`var(--color-${tone})`) ?? 'var(--color-stamp)')
  if (down) {
    const dulled = downBand(band, down)
    return {
      background: dulled,
      color: BAND_FOREGROUND[foregroundOn(dulled, 'ink')],
      ink
    }
  }
  return {
    background: band,
    color: BAND_FOREGROUND[foregroundOn(band, 'paper')],
    ink,
    ...(texture ? { grain: ink ? ('paper' as const) : ('ink' as const) } : {})
  }
}
