/**
 * A crawler's Scrap counts as steppers, each a Free Edit of the pool (ADR-021):
 * the Storage Bay's Adjust, and Pay Upkeep's when the pool is short.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { NUMERIC_TECH_LEVELS } from 'salvageunion-reference/rules'
import { Facts } from '../../components/app'
import { Stat } from '../../components/index'
import { addToScrapPool, scrapPoolBucket } from '../../lib/cargo/cargoTransfer'
import type { ExoticKey } from '../../lib/rules/exoticSalvage'
import { addToExotic, EXOTIC_RESOURCES, exoticBucket } from '../../lib/rules/exoticSalvage'
import { runWrite } from '../../lib/runWrite'
import { scrapTurn, writeInTurn } from '../../lib/writeInTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { UnitsStore } from '../../replica/units'
import { EXOTIC_NAME } from '../sheet/exoticNames.model'

export function ScrapSteppers({
  crawler,
  store,
  exotic = true
}: {
  crawler: Crawler
  store: UnitsStore
  /** Bio-Salvage and the rest, which pay no Upkeep. */
  exotic?: boolean
}) {
  const storeState = store()
  const pool = crawler.scrapPool ?? {}

  /** Write the freshest pool with one bucket moved to `next` (floored at 0). */
  function setPool(next: (current: NonNullable<Crawler['scrapPool']>) => Crawler['scrapPool']) {
    runWrite(() =>
      writeInTurn(scrapTurn(crawler.id), () => {
        const fresh = storeState.get('crawler', crawler.id) ?? crawler
        const scrapPool = next(fresh.scrapPool ?? {})
        return storeState.update('crawler', crawler.id, { scrapPool }, LIVE_SHEET_MANUAL)
      })
    )
  }
  const setScrap = (level: number, value: number) =>
    setPool(current => addToScrapPool(current, level, value - scrapPoolBucket(current, level)))
  const setExotic = (key: ExoticKey, value: number) =>
    setPool(current => addToExotic(current, key, value - exoticBucket(current, key)))

  return (
    <>
      <Facts
        className="su-scrap su-scrap--stepping"
        itemClassName="su-scrap__cell"
        label={buildSheetCopy('scrapPool')}
        caps={false}
        facts={NUMERIC_TECH_LEVELS.map(level => ({
          key: String(level),
          label: buildSheetCopy('techN', { tl: level }),
          value: (
            <Stat
              label={buildSheetCopy('t', { t: level })}
              value={scrapPoolBucket(pool, level)}
              min={0}
              mode="edit"
              stepperLabel={buildSheetCopy('tlScrap', { t: level })}
              onChange={next => setScrap(level, next)}
            />
          )
        }))}
      />
      {exotic && (
        <Facts
          facts={EXOTIC_RESOURCES.map(resource => ({
            key: resource.key,
            label: EXOTIC_NAME[resource.key],
            value: (
              <Stat
                label={EXOTIC_NAME[resource.key]}
                value={exoticBucket(pool, resource.key)}
                min={0}
                mode="edit"
                onChange={next => setExotic(resource.key, next)}
              />
            )
          }))}
        />
      )}
    </>
  )
}
