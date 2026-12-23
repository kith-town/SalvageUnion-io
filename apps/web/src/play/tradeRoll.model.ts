/**
 * This Downtime's Trading Bay roll, shared by the Trade step and Craft · Trade
 * (r8 D3): one roll a Downtime (Core Book p.223), whichever of them made it.
 * Held in the tab, as the roll always was, and let go when Downtime's column
 * goes (`clearTradeRolls`). Its own small module, so the column holds it
 * without loading the bays.
 */

import { create } from 'zustand'
import type { Ware } from './craftTrade.model'

/** A roll: what came up, what is for sale, and what of it is bought. */
export type TradeRoll = {
  rolled: { roll: number; label: string; tl: number }
  offers: Ware[]
  bought: readonly string[]
}

/**
 * The Downtimes whose Research Engineer's one craft (Core Book p.216) is
 * claimed from the room but not made: refused, or taken back with Undo. This
 * tab may make it; after a reload the crawler's own Crafting Bay still can,
 * which counts nothing. By run, so it outlasts leaving Play and never reaches the
 * next Downtime. `lost` are the ones this tab claimed and heard no answer to:
 * the craft stays offered here until the room says whose the claim is. `making`
 * are the ones whose craft is out now, wherever the panel that sent it has gone,
 * and `spent` those whose one craft is made, before the room's word of it is read.
 */
export const useResearchBack = create<{
  back: ReadonlySet<string>
  lost: ReadonlySet<string>
  making: ReadonlySet<string>
  spent: ReadonlySet<string>
  /** Note the craft as out (`true`) or answered. */
  make: (runId: string, out: boolean) => void
  lose: (runId: string) => void
  give: (runId: string, back: boolean) => void
}>(set => ({
  back: new Set(),
  lost: new Set(),
  making: new Set(),
  spent: new Set(),
  make: (runId, out) =>
    set(was => {
      const next = new Set(was.making)
      if (out) next.add(runId)
      else next.delete(runId)
      return { making: next }
    }),
  lose: runId => set(was => ({ lost: new Set(was.lost).add(runId) })),
  give: (runId, back) =>
    set(was => {
      const less = (ids: ReadonlySet<string>) => [...ids].filter(id => id !== runId)
      const [held, gone] = [less(was.back), less(was.spent)]
      if (back) held.push(runId)
      else gone.push(runId)
      return { back: new Set(held), spent: new Set(gone), lost: new Set(less(was.lost)) }
    })
}))

export const useTradeRolls = create<{
  byCrawler: Readonly<Record<string, TradeRoll>>
  put: (crawlerId: string, roll: TradeRoll) => void
}>(set => ({
  byCrawler: {},
  put: (crawlerId, roll) => set(was => ({ byCrawler: { ...was.byCrawler, [crawlerId]: roll } }))
}))

/** Forget every roll: Downtime is over. */
export function clearTradeRolls() {
  useTradeRolls.setState({ byCrawler: {} })
}
