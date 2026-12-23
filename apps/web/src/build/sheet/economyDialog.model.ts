/** The props the crawler-economy dialogs share (`CrawlerEconomyControl`). */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { Roll } from 'salvageunion-reference/rules'
import type { ChangeMeta, UnitsStore } from '../../replica/units'

/** What each economy dialog takes. */
export type EconomyDialogProps = {
  crawler: Crawler
  store: UnitsStore
  /** What its writes are tagged: the sheet's transaction, or Play's. */
  txn: ChangeMeta
  onClose: () => void
}

/** The dice for a roll on a table, by its name. */
export type RollFor = { rollFor: (tableName: string) => Promise<Roll> }
