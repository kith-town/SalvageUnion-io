/**
 * CrawlerEconomyControl — the crawler-economy dialogs (Core Book p.218-223):
 * Pay Upkeep with the failed-Upkeep Deterioration roll (`UpkeepDialog`),
 * Upgrade Crawler (`UpgradeDialog`), and the Trading Bay's Scrap exchange and
 * availability roll (`TradeDialog`).
 *
 * The crawler sheet opens all three from its masthead, a sanctioned exception
 * to ADR-021's lifecycle placement (`docs/ARCHITECTURE.md#live-sheet`); Play's
 * Downtime opens Upgrade and Trade (`PlayCrawlerWorks`, the Trade step) and
 * tags their writes its own (`txn`). Nothing here blocks: every gate is a
 * disabled button plus a visible advisory.
 *
 * ADR-007 automation boundary: deterministic bookkeeping auto-applies — the
 * Upkeep draw and its Upgrade-Pool credit, the Deterioration SP loss and its
 * "chosen at random" Bay damage, the upgrade's TL bump / pool spend / bay
 * repairs, and the Scrap exchanges (`ExoticTrade` too). The Deterioration 6-10
 * band (the PLAYER chooses a Bay) only shows an advisory here; the
 * availability roll is informational — the sheet buys nothing.
 *
 * Rolls are ephemeral (nothing persists but the applied bookkeeping). Pure
 * logic lives in lib/rules/crawlerEconomy.ts (injectable d20); the Upkeep and
 * Trading Bay dialogs' UI state is a pair of pure reducers in
 * `crawlerEconomyDialogState.model.ts`.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { Roll } from 'salvageunion-reference/rules'
import { rollForTable } from '../../components/index'
import { LIVE_SHEET_TXN } from '../../replica/provenance'
import type { ChangeMeta, UnitsStore } from '../../replica/units'
import { TradeDialog } from './TradeDialog'
import { UpgradeDialog } from './UpgradeDialog'
import { UpkeepDialog } from './UpkeepDialog'

/** Which economy dialog is open (the lozenge that was clicked). */
export type CrawlerEconomyDialog = 'upkeep' | 'upgrade' | 'trade'

type CrawlerEconomyControlProps = {
  crawler: Crawler
  /** Injectable store — defaults to useUnits. */
  store: UnitsStore
  /** The open dialog; null renders nothing. */
  open: CrawlerEconomyDialog | null
  onClose: () => void
  /**
   * The dice for a roll on a table, by its name: d20s and the random Bay.
   * Injectable for tests; defaults to the UI library's `rollForTable`
   * (@randsum/games/salvageunion for Crawler Deterioration, a named table).
   */
  rollFor?: (tableName: string) => Promise<Roll>
  /** What the writes are tagged; Play passes its own. */
  txn?: ChangeMeta
}

export function CrawlerEconomyControl({
  crawler,
  store,
  open,
  onClose,
  rollFor = rollForTable,
  txn = LIVE_SHEET_TXN
}: CrawlerEconomyControlProps) {
  const shared = { crawler, store, txn, onClose }
  // Each dialog mounts only while open so its roll/result state resets.
  return (
    <>
      {open === 'upkeep' && <UpkeepDialog {...shared} rollFor={rollFor} />}
      {open === 'upgrade' && <UpgradeDialog {...shared} />}
      {open === 'trade' && <TradeDialog {...shared} rollFor={rollFor} />}
    </>
  )
}
