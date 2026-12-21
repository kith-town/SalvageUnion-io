/**
 * A Game's crawler as the Game page's Crawlers row reads it
 * (docs/architecture/play.md §16).
 */

import { parseUnit } from 'game-domain/ops/applyOp'
import { crawlerMaxSP, resolvePool } from 'salvageunion-reference/rules'

/** What the card shows of a crawler. */
export type CrawlerReading = {
  /** The id its live sheet is addressed by. */
  id: string
  name: string
  sp: number
  maxSP: number
  techLevel: number
}

/** A listing row (`useGameListing`) as the card reads it, or null. */
export function readCrawler(row: { appId: string | null; body: unknown }): CrawlerReading | null {
  const parsed = parseUnit('crawler', row.body)
  if (!parsed.success) return null
  const crawler = parsed.data
  const maxSP = crawlerMaxSP(crawler)
  return {
    id: row.appId ?? crawler.id,
    name: crawler.name,
    sp: resolvePool(crawler.currentSP, maxSP),
    maxSP,
    techLevel: crawler.techLevel
  }
}

/**
 * The crawler's vitals, label first: `TL | 3`, `SP | 14/20`. The Game page's
 * crawler row reads only these: a crawler never lists its count of bays.
 */
export function crawlerVitals(
  crawler: CrawlerReading
): { label: string; value: string; chip: 'rank' | 'measure' }[] {
  return [
    { label: 'TL', value: String(crawler.techLevel), chip: 'rank' as const },
    { label: 'SP', value: `${crawler.sp}/${crawler.maxSP}`, chip: 'measure' as const }
  ]
}
