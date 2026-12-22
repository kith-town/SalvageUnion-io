/** A crawler's Scrap by Tech Level, six cells on the colour map, with any exotics it holds. */

import type { Crawler } from 'game-domain/schemas/crawler'
import { NUMERIC_TECH_LEVELS } from 'salvageunion-reference/rules'
import { Facts } from '../../components/app'
import type { CSSVarStyle } from '../../components/index'
import { TechLevel } from '../../components/index'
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
        facts={NUMERIC_TECH_LEVELS.map(level => {
          const count = scrapPoolBucket(pool, level)
          return {
            key: String(level),
            label: <TechLevel level={level} />,
            value: count,
            empty: count === 0,
            style: { '--tl': `var(--color-tl-${level})` } as CSSVarStyle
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
