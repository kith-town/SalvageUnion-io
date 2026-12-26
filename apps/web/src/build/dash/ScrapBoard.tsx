/** A crawler's Scrap by Tech Level, each named beside its count, with any exotics it holds. */

import type { Crawler } from 'game-domain/schemas/crawler'
import { NUMERIC_TECH_LEVELS } from 'salvageunion-reference/rules'
import { Facts } from '../../components/app'
import { scrapPoolBucket } from '../../lib/cargo/cargoTransfer'
import { EXOTIC_RESOURCES, exoticBucket, hasExotic } from '../../lib/rules/exoticSalvage'
import { buildSheetCopy } from '../../messages/build-sheet'
import { EXOTIC_NAME } from '../sheet/exoticNames.model'

export function ScrapBoard({ pool = {} }: { pool: Crawler['scrapPool'] }) {
  return (
    <>
      <Facts
        className="su-scrap"
        itemClassName="su-scrap__cell"
        label={buildSheetCopy('scrapPool')}
        caps={false}
        facts={NUMERIC_TECH_LEVELS.map(level => {
          const count = scrapPoolBucket(pool, level)
          return {
            key: String(level),
            label: buildSheetCopy('techN', { tl: level }),
            value: count,
            empty: count === 0
          }
        })}
      />
      {hasExotic(pool) && (
        <Facts
          facts={EXOTIC_RESOURCES.map(resource => ({
            key: resource.key,
            label: EXOTIC_NAME[resource.key],
            value: exoticBucket(pool, resource.key)
          }))}
        />
      )}
    </>
  )
}
