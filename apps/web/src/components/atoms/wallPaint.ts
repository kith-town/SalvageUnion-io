import type { CSSProperties } from 'react'
import { BAND_FOREGROUND, foregroundOn } from '../../design/contrast'
import { color } from '../../design/tokens'

/**
 * Each section's colour as a page's side wears it: the band itself in the light
 * look, a deep one in the dark (`theme.css`), where a wall of the bright colour
 * outshone the page. A band no section owns (Discord's, the grey of a page that
 * is not there) keeps its own.
 */
const WALLS: ReadonlyMap<string, string> = new Map([
  [color.wkLine, 'var(--color-wall-rules)'],
  [color.pilot, 'var(--color-wall-pilot)'],
  [color.mech, 'var(--color-wall-mech)'],
  [color.crawler, 'var(--color-wall-crawler)'],
  [color.crawlerBand, 'var(--color-wall-crawler)'],
  [color.adversary, 'var(--color-wall-adversary)']
])

/** What is printed on a band's wall: ink that turns with the look, or paper, which never does. */
export function onWall(band: string): string {
  const foreground = foregroundOn(band, 'ink')
  return foreground === 'ink' && WALLS.has(band)
    ? 'var(--color-wall-ink)'
    : BAND_FOREGROUND[foreground]
}

/**
 * A page's paint, as its frame sets it: its section's colour for what wears it
 * small (`--tone-band`: tabs, rules, table heads), and the wall behind its name.
 */
export function pagePaint(band: string): CSSProperties {
  return {
    '--tone-band': band,
    '--on-tone-band': BAND_FOREGROUND[foregroundOn(band, 'ink')],
    '--tone-wall': WALLS.get(band) ?? band,
    '--on-tone-wall': onWall(band)
  } as CSSProperties
}
