import type { Crawler } from 'game-domain/schemas/crawler'
import { NUMERIC_TECH_LEVELS } from 'salvageunion-reference/rules'
import { scrapPoolBucket } from '../../lib/cargo/cargoTransfer'
import { hasExotic } from '../../lib/rules/exoticSalvage'

/** Whether a crawler has any Scrap banked, exotics included. */
export const holdsScrap = (pool: Crawler['scrapPool']): boolean =>
  hasExotic(pool ?? {}) || NUMERIC_TECH_LEVELS.some(level => scrapPoolBucket(pool ?? {}, level) > 0)
