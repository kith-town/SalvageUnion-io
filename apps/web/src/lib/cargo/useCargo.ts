import type { UnitsStore } from '../../replica/units'
/**
 * useCargo — store-backed wrapper around the pure `cargoTransfer` reducer.
 * Owns persistence only: state is derived from the passed
 * entities on every render, an action runs the reducer, and on success the
 * changed sides are written back through the entity store (mech `cargoLots`;
 * crawler `cargoLots` + `scrapPool`).
 *
 * The mech/crawler variant lanes consume this read-only — the reducer
 * semantics (whole-lot stow, cap-checked load, bulk split, scrap TL-bucket
 * round-trip) live in cargoTransfer.ts.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import { useRef } from 'react'
import { mechMaxCargo } from 'salvageunion-reference/rules'
import { libCargoCopy } from '../../messages/lib-cargo'
import { LIVE_SHEET_MANUAL, SHEET_FITTED } from '../../replica/provenance'
import type { ChangeMeta } from '../../replica/units'
import { useUnits } from '../../replica/units'
import { failureMessage } from '../connection/useServerAction'
import { drawFromPool } from '../rules/crawlerEconomy'
import type { RuleBreak } from '../rules/ruleBreaks'
import { mechRuleBreaks, ruleBreaksMade } from '../rules/ruleBreaks'
import { loadoutTurn, scrapTurn, writeInTurn } from '../writeInTurn'
import type {
  CargoBoundaryState,
  CargoTransferAction,
  CargoTransferResult,
  CargoUsage
} from './cargoTransfer'
import { cargoTransfer, carrierCargoUsage, scrapPoolBucket, unstowAction } from './cargoTransfer'
import { copyNow, mountTakenBack } from './mountsBack'
import type { LotPart } from './partLots'
import { copiesOf, lotAsMounted, mountPart, placeOf, repairedLot, unmountPart } from './partLots'

type UseCargoOptions = {
  /** The mech side of the boundary (null/undefined when no mech is docked). */
  mech?: Mech | null
  /**
   * The assigned pilot's ability refs. Beefcake raises the piloted MECH's Cargo
   * Capacity by 6 (ADR-029), so cargo capacity cannot be derived from the mech
   * alone. Absent = unlinked, which correctly contributes nothing.
   */
  pilotAbilities?: string[]
  /** The crawler side (null/undefined when no crawler is linked). */
  crawler?: Crawler | null
  /** Injectable store hook for testing; the real Zustand store otherwise. */
  store?: UnitsStore
  /** When true every transfer refuses — read-only sheet contexts. */
  readOnly?: boolean
  /**
   * The viewer may not write the crawler: a player's own mech sheet in a Game,
   * whose crawler the Mediator keeps (ADR-038 §5). Every move that writes the
   * crawler side refuses with `CRAWLER_KEPT_BY_MEDIATOR`; the mech hold's own
   * Load and Unload still work.
   */
  crawlerReadOnly?: boolean
  /**
   * Change Log provenance for the writes this hook commits (ADR-022).
   *
   * Defaults to the Live Sheet's manual tag because that is where cargo is
   * moved by hand; a caller in Play should pass `PLAY_TXN` so the
   * log distinguishes an enforced transaction from someone dragging a lot.
   */
  meta?: ChangeMeta
}

/**
 * Why a player's crawler-side cargo moves are closed. The server refuses them
 * (`assertMayEditCrawler`); saying so on the control beats a refusal toast after
 * the press.
 */
export const CRAWLER_KEPT_BY_MEDIATOR = libCargoCopy('mediatorKeepsTheCrawler')

/** The hold a lot lies in: the mech's own, or the crawler's Storage Bay. */
export type HoldSide = 'mech' | 'crawler'

type FitResult = CargoTransferResult & {
  breaks?: RuleBreak[]
  /** What it wrote on the sheet whose hold the part left, for its Undo to find (`undoToast`). */
  wrote?: Readonly<Record<string, unknown>>
}

export type UseCargoResult = {
  state: CargoBoundaryState
  /**
   * Why the crawler side is closed to this viewer, or null when it is open.
   * Moves across the boundary and edits to the Storage Bay need it open.
   */
  crawlerLocked: string | null
  /** Mech hold usage (used/cap/free/over). `over` renders honest red pips. */
  usage: CargoUsage
  /** Read a crawler scrap-pool TL bucket (absent buckets read as 0). */
  poolBucket: (tl: number) => number
  /** Mech → crawler, whole lot. SCRAP lots deposit the TL pool bucket. */
  stow: (lotId: string) => Promise<CargoTransferResult>
  /**
   * Undo a stow (r3 F1): the lot back out of the bay, or its Scrap back out of
   * its pool bucket, reduced against both sides as they now stand.
   */
  takeBack: (lot: CargoLot) => Promise<CargoTransferResult>
  /** The mech whose hold this is, or null: the sheet a stow's Undo belongs to. */
  carrierId: string | null
  /** The crawler whose Storage Bay this is, or null: the sheet its lots' Undo lines belong to. */
  bayId: string | null
  /** Crawler → mech, cap-checked; bulk lots split and mint a new lot. */
  load: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Pool → mech as a bulk SCRAP lot (merges into a same-TL lot). */
  withdrawScrap: (tl: number, qty: number) => Promise<CargoTransferResult>
  /** Add a lot directly to the mech hold. Needs a mech, NOT a crawler. */
  addMechLot: (lot: CargoLot, meta?: ChangeMeta) => Promise<CargoTransferResult>
  /** Discard a lot from the mech hold, or `qty` of a stack. Needs a mech, NOT a crawler. */
  removeMechLot: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Add a lot directly to the crawler Storage Bay. Needs a crawler, NOT a mech. */
  addCrawlerLot: (lot: CargoLot) => Promise<CargoTransferResult>
  /** Discard a lot from the crawler Storage Bay. Needs a crawler, NOT a mech. */
  removeCrawlerLot: (lotId: string, qty?: number) => Promise<CargoTransferResult>
  /** Break a stowed part down into Scrap in the pool (Core Book p.97). Needs a crawler. */
  scrapCrawlerLot: (lotId: string) => Promise<CargoTransferResult>
  /** Undo a break-down: the part back in the bay, its Scrap out of the pool. */
  unscrapCrawlerLot: (lot: CargoLot) => Promise<CargoTransferResult>
  /**
   * Mount a part from either hold onto the mech (Core Book p.249), which a
   * Damaged one may not be. Slots stay advisory: `breaks` is what it broke.
   */
  fit: (lotId: string, side: HoldSide) => Promise<FitResult>
  /** Undo a fit: the part off the mech as it now is, back in the hold it left. */
  unfit: (lot: CargoLot, side: HoldSide) => Promise<CargoTransferResult>
  /**
   * Repair a Damaged part where it lies (p.248), paid from the pool in Scrap of
   * `payFromTl` or higher (a short pool spends what it has), or null for unpaid.
   */
  repairLot: (
    lotId: string,
    side: HoldSide,
    payFromTl: number | null,
    cost: number
  ) => Promise<CargoTransferResult>
}

/**
 * `storeState.transfer` REJECTS when a patch fails its Zod parse, so an awaited
 * call that is not guarded escapes as an unhandled rejection and the caller sees
 * nothing happen. Fold that into the ordinary refusal channel instead, so every
 * failure reaches the UI as an `{ ok: false, reason }` it already knows how to
 * report.
 */
async function commitUpdates(
  run: () => Promise<unknown>,
  result: CargoTransferResult
): Promise<CargoTransferResult> {
  try {
    await run()
    return result
  } catch (error) {
    return {
      ok: false,
      reason: failureMessage(error, libCargoCopy('changeNotSaved'))
    }
  }
}

export function useCargo({
  pilotAbilities,
  mech,
  crawler,
  store = useUnits,
  readOnly = false,
  crawlerReadOnly = false,
  meta = LIVE_SHEET_MANUAL
}: UseCargoOptions): UseCargoResult {
  const storeState = store()
  const crawlerLocked = crawlerReadOnly ? CRAWLER_KEPT_BY_MEDIATOR : null
  // Each lot fitted here: its part, and how many copies the Mech had with it.
  const fitted = useRef(new Map<string, { part: LotPart; copies: number; at: number }>())

  const state: CargoBoundaryState = {
    carrierLots: mech?.cargoLots ?? [],
    carrierCargoCap: mech ? mechMaxCargo(mech, undefined, { abilities: pilotAbilities }) : 0,
    depotLots: crawler?.cargoLots ?? [],
    scrapPool: crawler?.scrapPool ?? {}
  }

  /** Both sides as the store holds them now, not as this render saw them. */
  function freshState(): CargoBoundaryState {
    const freshMech = (mech && storeState.get('mech', mech.id)) ?? mech
    const freshCrawler = (crawler && storeState.get('crawler', crawler.id)) ?? crawler
    return {
      carrierLots: freshMech?.cargoLots ?? [],
      carrierCargoCap: freshMech
        ? mechMaxCargo(freshMech, undefined, { abilities: pilotAbilities })
        : 0,
      depotLots: freshCrawler?.cargoLots ?? [],
      scrapPool: freshCrawler?.scrapPool ?? {}
    }
  }

  async function dispatch(
    action: CargoTransferAction,
    from: CargoBoundaryState = freshState()
  ): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!mech)
      return {
        ok: false,
        reason: libCargoCopy('noMechToTransfer')
      }
    if (!crawler) {
      return {
        ok: false,
        reason: libCargoCopy('noCrawlerToTransfer')
      }
    }
    if (crawlerLocked !== null) return { ok: false, reason: crawlerLocked }

    const result = cargoTransfer(from, action)
    if (!result.ok) return result

    // Both sides of the boundary commit together, in one server mutation, so a
    // refusal or a crash between two sequential writes cannot vanish or
    // duplicate the moved lot.
    const updates: Parameters<typeof storeState.transfer>[0]['updates'] = []
    if (result.changed.carrier) {
      updates.push({ type: 'mech', id: mech.id, patch: { cargoLots: result.state.carrierLots } })
    }
    if (result.changed.depot) {
      updates.push({
        type: 'crawler',
        id: crawler.id,
        patch: { cargoLots: result.state.depotLots, scrapPool: result.state.scrapPool }
      })
    }
    if (updates.length === 0) return result
    return commitUpdates(() => storeState.transfer({ updates }, meta), result)
  }

  // Mech-hold-local edits: the mech's own cargo hold is its own container, so
  // add/discard require only a docked mech — no crawler boundary. Persists the
  // mech side alone.
  async function dispatchMechLocal(
    action: CargoTransferAction,
    as = meta
  ): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!mech) {
      return { ok: false, reason: libCargoCopy('noMechToStoreCargoIn') }
    }

    // Reduce against a FRESH read, not the render-time `state` snapshot. These
    // are per-lot buttons on a list, so two clicks can land before the store
    // round-trip re-renders; both would otherwise compute from the same base
    // array and the second write would resurrect the lot the first removed.
    // Same fix the sheet controls already use (`freshEntity`).
    const freshMech = storeState.get('mech', mech.id) ?? mech
    const result = cargoTransfer(
      {
        ...state,
        carrierLots: freshMech.cargoLots ?? [],
        carrierCargoCap: mechMaxCargo(freshMech, undefined, { abilities: pilotAbilities })
      },
      action
    )
    if (!result.ok) return result

    if (!result.changed.carrier) return result
    // One Mech's own field, so offline it waits as its other edits do (ADR-063).
    return commitUpdates(
      () => storeState.update('mech', mech.id, { cargoLots: result.state.carrierLots }, as),
      result
    )
  }

  // Crawler-bay-local edits: the Storage Bay is its own container, so add/discard
  // require only a linked crawler — no docked mech. Persists the crawler side
  // alone: its lots, and the pool, which Scrap added here goes into (r5 B3).
  async function dispatchCrawlerLocal(action: CargoTransferAction): Promise<CargoTransferResult> {
    if (readOnly) return { ok: false, reason: libCargoCopy('sheetIsReadOnly') }
    if (!crawler) {
      return { ok: false, reason: libCargoCopy('noCrawlerToStoreCargoIn') }
    }
    if (crawlerLocked !== null) return { ok: false, reason: crawlerLocked }

    // Fresh read before reducing — see `dispatchMechLocal`. The Storage Bay's
    // per-lot Unstow has the same double-click hazard.
    const freshCrawler = storeState.get('crawler', crawler.id) ?? crawler
    const from = {
      ...state,
      depotLots: freshCrawler.cargoLots ?? [],
      scrapPool: freshCrawler.scrapPool ?? {}
    }
    const result = cargoTransfer(from, action)
    if (!result.ok) return result

    if (!result.changed.depot) return result
    return commitUpdates(
      () =>
        storeState.transfer(
          {
            updates: [
              {
                type: 'crawler',
                id: crawler.id,
                patch:
                  result.state.scrapPool === from.scrapPool
                    ? { cargoLots: result.state.depotLots }
                    : { cargoLots: result.state.depotLots, scrapPool: result.state.scrapPool }
              }
            ]
          },
          meta
        ),
      result
    )
  }

  /** Why a part in `side`'s hold cannot be worked on here, or null. */
  function holdRefusal(side: HoldSide): string | null {
    if (readOnly) return libCargoCopy('sheetIsReadOnly')
    if (side === 'mech') return mech ? null : libCargoCopy('noMechToStoreCargoIn')
    return crawler ? crawlerLocked : libCargoCopy('noCrawlerToStoreCargoIn')
  }

  /** Write a hold's lots with the mech's and the pool's own changes, in one batch. */
  async function writeHold(
    side: HoldSide,
    lots: CargoLot[],
    { onMech, scrapPool }: { onMech?: Partial<Mech>; scrapPool?: Crawler['scrapPool'] }
  ): Promise<CargoTransferResult> {
    const mechPatch = { ...(side === 'mech' ? { cargoLots: lots } : {}), ...onMech }
    const crawlerPatch = {
      ...(side === 'crawler' ? { cargoLots: lots } : {}),
      ...(scrapPool === undefined ? {} : { scrapPool })
    }
    const updates: Parameters<typeof storeState.transfer>[0]['updates'] = []
    if (mech && Object.keys(mechPatch).length > 0)
      updates.push({ type: 'mech', id: mech.id, patch: mechPatch })
    if (crawler && Object.keys(crawlerPatch).length > 0)
      updates.push({ type: 'crawler', id: crawler.id, patch: crawlerPatch })
    const from = freshState()
    // The Mech's own hold alone waits offline, as its other edits do (ADR-063).
    const write = () =>
      mech && updates.length === 1 && updates[0]?.type === 'mech'
        ? storeState.update('mech', mech.id, mechPatch, meta)
        : // Of two units (a part from the bay, a repair the pool paid): each log holds only its own half.
          storeState.transfer({ updates }, updates.length > 1 ? SHEET_FITTED : meta)
    return commitUpdates(write, {
      ok: true,
      state: { ...from, ...(side === 'mech' ? { carrierLots: lots } : { depotLots: lots }) },
      changed: { carrier: side === 'mech', depot: side === 'crawler' || scrapPool !== undefined }
    })
  }

  const lotsIn = (side: HoldSide) => {
    const from = freshState()
    return side === 'mech' ? from.carrierLots : from.depotLots
  }

  async function fit(lotId: string, side: HoldSide): Promise<FitResult> {
    const refusal = holdRefusal(side)
    if (refusal !== null) return { ok: false, reason: refusal }
    if (!mech) return { ok: false, reason: libCargoCopy('noMechToFitTo') }
    const lots = lotsIn(side)
    const lot = lots.find(each => each.id === lotId)
    if (lot?.part === undefined) return { ok: false, reason: libCargoCopy('partIsGone') }
    if (lot.part.damaged)
      return { ok: false, reason: libCargoCopy('damagedCannotBeFitted', { name: lot.name }) }
    const before = storeState.get('mech', mech.id) ?? mech
    const onMech = mountPart(before, lot.part)
    const left = lots.filter(each => each.id !== lotId)
    const after = { ...before, ...onMech, ...(side === 'mech' ? { cargoLots: left } : {}) }
    const result = await writeHold(side, left, { onMech })
    if (result.ok)
      fitted.current.set(lotId, {
        part: lot.part,
        copies: copiesOf(after, lot.part),
        at: Date.now()
      })
    return {
      ...result,
      wrote: { ...(side === 'mech' ? onMech : {}), cargoLots: left },
      breaks: ruleBreaksMade(
        mechRuleBreaks(before, pilotAbilities),
        mechRuleBreaks(after, pilotAbilities)
      )
    }
  }

  async function unfit(lot: CargoLot, side: HoldSide): Promise<CargoTransferResult> {
    const refusal = holdRefusal(side)
    if (refusal !== null) return { ok: false, reason: refusal }
    // Back already (Ctrl+Z, the Change Log): the copy on the Mech is another's.
    const held = freshState()
    if ([...held.carrierLots, ...held.depotLots].some(each => each.id === lot.id))
      return { ok: false, reason: libCargoCopy('partIsBack', { name: lot.name }) }
    const now = mech && (storeState.get('mech', mech.id) ?? mech)
    const mine = fitted.current.get(lot.id)
    // Taken off since: a copy still there is another's, and stays.
    const copy = now && mine && copyNow(now.id, mine.part.slug, mine.copies, mine.at)
    if (now && mine && copy && copiesOf(now, mine.part) < copy)
      return { ok: false, reason: libCargoCopy('partIsGone') }
    const onMech = now && lot.part ? unmountPart(now, lot.part, copy ?? undefined) : null
    // As it is now, not as it was fitted: marked Damaged since, it goes back so.
    const asIs =
      now && lot.part && lotAsMounted(now, lot, placeOf(now, lot.part, copy ?? undefined))
    if (!onMech || !asIs) return { ok: false, reason: libCargoCopy('partIsGone') }
    const result = await writeHold(side, [asIs, ...lotsIn(side)], { onMech })
    if (result.ok && now && mine) {
      fitted.current.delete(lot.id)
      mountTakenBack(now.id, mine.part.slug, mine.copies)
    }
    return result
  }

  async function repairLot(
    lotId: string,
    side: HoldSide,
    payFromTl: number | null,
    cost: number
  ): Promise<CargoTransferResult> {
    const refusal = holdRefusal(side) ?? (payFromTl === null ? null : crawlerLocked)
    if (refusal !== null) return { ok: false, reason: refusal }
    const lots = lotsIn(side)
    if (!lots.some(each => each.id === lotId && each.part?.damaged))
      return { ok: false, reason: libCargoCopy('partIsGone') }
    const repaired = lots.map(each => (each.id === lotId ? repairedLot(each) : each))
    if (payFromTl === null || !crawler) return writeHold(side, repaired, {})
    const { pool } = drawFromPool(freshState().scrapPool, payFromTl, cost, { partial: true })
    return writeHold(side, repaired, { scrapPool: pool })
  }

  /**
   * One move at a time, read when its turn comes: a second press made before
   * the first is answered never puts back what that one took. A move can spend
   * the pool too, so it waits for the crawler's Scrap as well, and a Fit writes
   * the loadout, so it waits for the sheet's own edits of it.
   */
  function inTurn<T>(move: () => Promise<T>): Promise<T> {
    const paid = () => (crawler ? writeInTurn(scrapTurn(crawler.id), move) : move())
    return mech ? writeInTurn(loadoutTurn(mech.id), paid) : paid()
  }

  return {
    state,
    crawlerLocked,
    usage: carrierCargoUsage(state.carrierLots, state.carrierCargoCap),
    poolBucket: tl => scrapPoolBucket(state.scrapPool, tl),
    stow: lotId => inTurn(() => dispatch({ type: 'stow', lotId })),
    takeBack: lot => inTurn(() => dispatch(unstowAction(lot))),
    carrierId: mech?.id ?? null,
    bayId: crawler?.id ?? null,
    load: (lotId, qty) => inTurn(() => dispatch({ type: 'load', lotId, qty })),
    withdrawScrap: (tl, qty) => inTurn(() => dispatch({ type: 'withdraw-scrap', tl, qty })),
    addMechLot: (lot, as) => inTurn(() => dispatchMechLocal({ type: 'add-carrier-lot', lot }, as)),
    removeMechLot: (lotId, qty) =>
      inTurn(() => dispatchMechLocal({ type: 'remove-carrier-lot', lotId, qty })),
    addCrawlerLot: lot => inTurn(() => dispatchCrawlerLocal({ type: 'add-depot-lot', lot })),
    removeCrawlerLot: (lotId, qty) =>
      inTurn(() => dispatchCrawlerLocal({ type: 'remove-depot-lot', lotId, qty })),
    scrapCrawlerLot: lotId =>
      inTurn(() => dispatchCrawlerLocal({ type: 'scrap-depot-lot', lotId })),
    unscrapCrawlerLot: lot =>
      inTurn(() => dispatchCrawlerLocal({ type: 'unscrap-depot-lot', lot })),
    fit: (...args) => inTurn(() => fit(...args)),
    unfit: (...args) => inTurn(() => unfit(...args)),
    repairLot: (...args) => inTurn(() => repairLot(...args))
  }
}
