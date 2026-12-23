/**
 * A crawler at 0 SP rolls on the Crawler Damage Table (Core Book p.219): one
 * line saying so, the table a press away. Nothing above 0.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { entityRef, SalvageUnionReference } from 'salvageunion-reference'
import { crawlerMaxSP, resolvePool } from 'salvageunion-reference/rules'
import { Mention } from '../../components/index'
import { readReference } from '../../lib/readReference'
import { buildSheetCopy } from '../../messages/build-sheet'

export function CrawlerAtZero({ crawler }: { crawler: Crawler }) {
  if (resolvePool(crawler.currentSP, crawlerMaxSP(crawler)) > 0) return null
  const table = readReference(
    'CrawlerAtZero',
    () => SalvageUnionReference.RollTables.getByName('Crawler Damage'),
    undefined
  )
  return (
    <p className="su-play-resolve__note" role="status">
      {buildSheetCopy('crawlerAtZeroSp')}{' '}
      <Mention entityRef={table ? entityRef(table) : undefined}>
        {buildSheetCopy('crawlerDamageTable')}
      </Mention>{' '}
      {buildSheetCopy('crawlerDamagePage')}
    </p>
  )
}
