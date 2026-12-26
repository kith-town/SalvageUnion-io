import { resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import type { UnitsStore } from '../../replica/units'
/**
 * useMechSheetActions — every write the mech Live Sheet can make, in one place.
 *
 * The sibling of `pilotSheetActions.model.ts`, and the same rationale: nine handlers
 * each re-spelling `storeState.update('mech', mech.id, …, LIVE_SHEET_MANUAL)`
 * is what made the offline-refusal wrapper a ~45-site edit. There is one
 * `write()` here, and one `writeAwait()` for the handlers that must sequence
 * something after the write lands (the destroyed-undo toast, the scrap-pool
 * deduction that follows a repair).
 *
 * `writeAwait` deliberately does NOT catch: catching inside would let the undo
 * toast — and the pool deduction — proceed off a write that never landed. The
 * rejection propagates out of the handler instead, and the sheet runs each
 * awaited handler through `runWrite`, so a refused write is told to the player
 * rather than left as an unhandled rejection (CANTINA-D).
 *
 * Every handler reads the FRESHEST record via `freshEntity` rather than the
 * render-time prop, so rapid sequential edits do not stomp each other.
 */

import {
  addCopy,
  copiesOf,
  copyKeys,
  removeCopy,
  restoreCopy,
  sameCopies,
  slugOfCopy
} from 'game-domain/itemCopies'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { Mech } from 'game-domain/schemas/mech'
import { useRef, useState } from 'react'
import type { SoftWarning } from 'salvageunion-reference/rules'
import { toast } from '../../components/index'
import { useSoftWarnings } from '../../components/shared/useSoftWarnings'
import { lotOfInstalled } from '../../lib/cargo/partLots'
import { reportCargo } from '../../lib/cargo/reportCargo'
import type { UseCargoResult } from '../../lib/cargo/useCargo'
import { drawFromPool } from '../../lib/rules/crawlerEconomy'
import { mechRuleBreaks, ruleBreaksMade } from '../../lib/rules/ruleBreaks'
import { landed, runWrite } from '../../lib/runWrite'
import { loadoutTurn, scrapTurn, writeInTurn } from '../../lib/writeInTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libCargoCopy } from '../../messages/lib-cargo'
import {
  LIVE_SHEET_MANUAL,
  LIVE_SHEET_OVERRIDE,
  liveSheetFor,
  SHEET_STORED
} from '../../replica/provenance'
import type { ChangeMeta, UnitsState } from '../../replica/units'
import { destroyedUndoToast } from './destroyedUndoToast.model'
import { changedFields, freshEntity } from './freshEntity.model'
import { removalsOut } from './removals.model'
import { cargoBreakToast, ruleBreakToast } from './ruleBreakToast.model'
import type { SheetPatch } from './sheetViewProps.model'
import { undoToast } from './undoToast.model'

export type ItemKind = 'system' | 'module'

type MechSheetActionsOptions = {
  mech: Mech
  /** Injectable store hook — forwarded to `useSoftWarnings`. */
  store: UnitsStore
  storeState: UnitsState
  /** The linked home crawler, or null — the repair scrap-pool deduction target. */
  crawler: Crawler | null
  /** The assigned pilot's abilities: one can raise the mech's Cargo Capacity (ADR-029). */
  pilotAbilities?: string[]
  /** Where a removed part can be stored: the crawler's bay when the viewer may write it, else the hold. */
  cargo: UseCargoResult
}

const conditionsOf = (of: Mech, kind: ItemKind) =>
  (kind === 'system' ? of.systemConditions : of.moduleConditions) ?? {}

/**
 * Whether the part that came off `index` is on the Mech again, `left` being the
 * Mech as the removal left it. Put back, it stands where it did, as it was; a
 * copy added since goes on last, Intact, and is another.
 */
function isBack(now: Mech, left: Mech, kind: ItemKind, index: number, lot: CargoLot): boolean {
  const slug = lot.part?.slug ?? ''
  if (copiesOf(now, slug) <= copiesOf(left, slug)) return false
  const [slugs, had] = kind === 'system' ? [now.systems, left.systems] : [now.modules, left.modules]
  const addedLast = had.every((each, at) => slugs[at] === each)
  if (!addedLast) return true
  const keys = copyKeys(slugs)
  return (
    index >= had.length &&
    slugs.some(
      (each, at) =>
        at >= had.length &&
        each === slug &&
        ((conditionsOf(now, kind)[keys[at] ?? each] ?? 'intact') !== 'intact') ===
          (lot.part?.damaged === true)
    )
  )
}

export type MechSheetActions = {
  patchMech: SheetPatch
  /** A play-state write made for one of the mech's items, which the Change Log names (r5 C9). */
  patchFor: (fields: Partial<Mech>, did: string) => void
  overrideMechMax: (fields: Partial<Mech>) => void
  addItem: (kind: ItemKind, slug: string) => void
  removeItem: (kind: ItemKind, index: number) => void
  /** One installed copy's, each by its own key (`copyKeys`). */
  setItemCondition: (kind: ItemKind, itemKey: string, next: ItemCondition) => Promise<void>
  setItemUses: (itemKey: string, next: number) => Promise<void>
  repairItem: (
    kind: ItemKind,
    itemKey: string,
    payFromTl: number | null,
    cost: number
  ) => Promise<void>
  saveQuirk: (next: string) => void
  saveAppearance: (next: string) => void
  saveDescription: (next: string) => void
  /** Advisory soft-warning state for the confirm dialog. */
  warnings: SoftWarning[]
  warningSubtitle: string | null
  /** Discard the pending build edit (dialog "Fix it"). */
  cancelBuildEdit: () => void
  /** Persist the pending build edit despite its warnings (dialog "Save anyway"). */
  confirmBuildEdit: () => void
}

export function useMechSheetActions({
  mech,
  store,
  storeState,
  crawler,
  pilotAbilities,
  cargo
}: MechSheetActionsOptions): MechSheetActions {
  // Soft warnings (ADR-021) on the one mech BUILD edit the rules
  // evaluate: system removal. Play-state writes (SP/EP/heat, conditions, item
  // activation) deliberately bypass this — they are transient combat state.
  // `toSnapshot` is REQUIRED: Mech.systems is a slug array, while the rules
  // read `{ ref, requires }` structs.
  const softWarnings = useSoftWarnings({
    entityType: 'mech',
    entityId: mech.id,
    toSnapshot: m => ({ systems: m.systems.map(ref => ({ ref })) }),
    store
  })
  const [warningSubtitle, setWarningSubtitle] = useState<string | null>(null)
  // The removal the dialog asks about, made on its press.
  const confirming = useRef<(() => void) | null>(null)
  const removals = useRef(removalsOut())

  /** Freshest mech from the store — rapid actions must not stomp each other. */
  function freshMech(): Mech {
    return freshEntity(storeState, 'mech', mech)
  }

  /**
   * The one fire-and-forget write on this sheet — see the header note. A write
   * that takes the loadout over its slots or the hold over its Cargo, or
   * further over, still saves, and says so as it does (R71). Resolves whether
   * it landed, for what must wait on it; a refusal has said so.
   */
  function write(fields: Partial<Mech>, meta: ChangeMeta = LIVE_SHEET_MANUAL): Promise<boolean> {
    if ('systems' in fields || 'modules' in fields || 'chassisRef' in fields) {
      const before = freshMech()
      ruleBreakToast(
        mech.id,
        ruleBreaksMade(
          mechRuleBreaks(before, pilotAbilities),
          mechRuleBreaks({ ...before, ...fields }, pilotAbilities)
        )
      )
    }
    return landed(() => storeState.update('mech', mech.id, fields, meta))
  }

  /**
   * A write of the loadout, or of what is kept beside it, made in turn from the
   * Mech as the write before it left it. Null from `make` writes nothing: the
   * part is gone, and the player is told. Resolves whether it landed.
   */
  function writeParts(make: (now: Mech) => Partial<Mech> | null): Promise<boolean> {
    return writeInTurn(loadoutTurn(mech.id), async () => {
      const fields = make(freshMech())
      if (fields !== null) return write(fields)
      toast(libCargoCopy('partIsGone'))
      return false
    })
  }

  /** The one awaited write on this sheet — see the header note. */
  function writeAwait(
    fields: Partial<Mech>,
    meta: ChangeMeta = LIVE_SHEET_MANUAL
  ): Promise<unknown> {
    return storeState.update('mech', mech.id, fields, meta)
  }

  /** Partial merge on this mech; an updater reads the freshest record, in the loadout's turn. */
  const patchMech: SheetPatch = input => {
    if (typeof input === 'function') void writeParts(input)
    else void write(input)
  }

  // Cap overrides (ADR-022 amendment, Free Edit): a pinned maximum is stored
  // ABSOLUTELY in max*Override. The derivation keeps running underneath, so the
  // gauge can show "overridden from N" and revert by clearing the pin.
  //
  // A pin is its own field, never a signed delta: one field carrying both a
  // hand pin and every rules modifier would render an automatic contribution as
  // an override. See ADR-029.
  //
  // Callers normalise the pin with `pinFor` (a pin equal to the derivation is
  // written as none); a commit that changes nothing is not written at all.
  const overrideMechMax = (fields: Partial<Mech>) => {
    const changed = changedFields(freshMech(), fields)
    if (changed) write(changed, LIVE_SHEET_OVERRIDE)
  }

  // Collection add/remove (unified edit language archetype B) — always
  // available, writes through immediately (The app auto-saves; no Save button).
  // Reads the FRESHEST record so rapid picker clicks don't race the async
  // store write. Duplicates are rules-legal; capacity stays soft.
  // Hand-editing the loadout never clears startingPatternRef: it is where the mech
  // started, not what it is now. Free Edit: add/remove is not rule-gated (ADR-021).
  function addItem(kind: ItemKind, slug: string) {
    void writeParts(now => addCopy(now, kind, slug))
  }

  /**
   * Remove one installed item. System removal is the one mech BUILD edit the
   * soft-warning rules evaluate (SYSTEM_DEPENDENCY_REMOVED — "a system another
   * system depends on is being removed"), so it previews first and confirms
   * only when something is flagged. Module removal has no such rule and writes
   * straight through.
   */
  function removeItem(kind: ItemKind, index: number) {
    const fresh = freshMech()
    const slug = (kind === 'system' ? fresh.systems : fresh.modules)[index] ?? ''
    // A removal lands at once and offers its own Undo (r4 E3): that one item
    // back, choices and all, on the loadout as it is by then.
    // A part still in one piece can go into store instead (Core Book p.228).
    const lot = lotOfInstalled(fresh, kind, index)
    const offerUndo = (name: string | undefined, after: Partial<Mech>, off: Promise<boolean>) => {
      // The Mech as the removal left it: null where it did not land.
      const left = off.then(landed => (landed ? freshMech() : null))
      undoToast(
        buildSheetCopy('removedName', { name: name ?? buildSheetCopy('item') }),
        () => void writeParts(now => restoreCopy(now, fresh, kind, index)),
        mech.id,
        {
          stack: true,
          // Only once it is off: put back beside a copy the room kept, it would be two.
          landed: off,
          // Its conditions and Uses too, so the history takes it back only while
          // they still stand: a copy marked since has another key by then.
          wrote: {
            ...(kind === 'system'
              ? { systemConditions: fresh.systemConditions }
              : { moduleConditions: fresh.moduleConditions }),
            itemUses: fresh.itemUses,
            ...after
          },
          ...(lot
            ? {
                also: {
                  label: buildSheetCopy('storeIt'),
                  onClick: () => storePart(lot, kind, index, left)
                }
              }
            : {})
        }
      )
    }
    const name =
      (slug && (kind === 'system' ? resolveSystemRef : resolveModuleRef)(slug)?.name) || slug
    const patch = removeCopy(fresh, kind, index)
    const remove = () => {
      const off = removals.current(fresh, kind, index, writeParts)
      // Its removal is out already: this press was the same copy's.
      if (off !== null) offerUndo(name, patch, off)
    }
    if (kind === 'module' || softWarnings.preview(patch).length === 0) return remove()
    confirming.current = remove
    setWarningSubtitle(`Remove ${name || 'system'}`)
  }

  /**
   * Put a part that came off into the Mech's Cargo, from where Stow sends it to
   * the crawler's Storage Bay. A change of this sheet, after the removal: Undo
   * takes the lot back before it mounts the part, so there is never one of each
   * (and an Undo made first takes this offer's toast down with it). `left` is
   * the Mech as the removal left it: a part the room kept there, or one put
   * back since from another tab, is never stored.
   */
  async function storePart(
    lot: CargoLot,
    kind: ItemKind,
    index: number,
    left: Promise<Mech | null>
  ) {
    const was = await left
    if (was === null) return
    if (isBack(freshMech(), was, kind, index, lot)) {
      toast(libCargoCopy('partIsMounted', { name: lot.name }))
      return
    }
    const stored = cargo.addMechLot(lot, SHEET_STORED)
    reportCargo(stored)
    const result = await stored
    if (!result.ok) return
    toast(buildSheetCopy('storedInCargo', { name: lot.name }))
    cargoBreakToast(mech.id, cargo.usage, result)
  }

  /**
   * Write what is kept for one installed copy, in the loadout's turn. Its key
   * names it as the sheet read at the press (`seen`): once a copy of the same
   * part has gone on or off since, nothing is written and the player is told.
   * Null from `make` writes nothing. Resolves whether it wrote.
   */
  async function markPart(
    itemKey: string,
    make: (now: Mech) => Partial<Mech> | null,
    seen = freshMech()
  ): Promise<boolean> {
    const patch = await writeInTurn(loadoutTurn(mech.id), async () => {
      const now = freshMech()
      const fields = sameCopies(now, seen, itemKey) ? make(now) : null
      if (fields !== null) await writeAwait(fields)
      return fields
    })
    if (patch === null) toast(libCargoCopy('partIsGone'))
    return patch !== null
  }

  const conditionMade = (of: Mech, kind: ItemKind, itemKey: string, condition: ItemCondition) => {
    const next = { ...conditionsOf(of, kind), [itemKey]: condition }
    return kind === 'system' ? { systemConditions: next } : { moduleConditions: next }
  }

  async function setItemCondition(kind: ItemKind, itemKey: string, next: ItemCondition) {
    const was: { condition: ItemCondition } = { condition: 'intact' }
    const marked = await markPart(itemKey, now => {
      was.condition = conditionsOf(now, kind)[itemKey] ?? 'intact'
      return conditionMade(now, kind, itemKey, next)
    })
    // Landing on 'destroyed' offers a one-tap Undo (mis-tap mid-combat).
    if (marked && next === 'destroyed' && was.condition !== 'destroyed') {
      const slug = slugOfCopy(itemKey)
      const name =
        (kind === 'system' ? resolveSystemRef(slug) : resolveModuleRef(slug))?.name ?? slug
      const seen = freshMech()
      destroyedUndoToast(name, () => {
        const back = (now: Mech) =>
          conditionsOf(now, kind)[itemKey] === 'destroyed'
            ? conditionMade(now, kind, itemKey, was.condition)
            : null
        runWrite(() => markPart(itemKey, back, seen))
      })
    }
  }

  async function setItemUses(itemKey: string, next: number) {
    await markPart(itemKey, now => ({
      itemUses: { ...now.itemUses, [itemKey]: Math.max(0, next) }
    }))
  }

  /**
   * Repair to Intact (half SV in Scrap — the cost is shown on the button).
   * `payFromTl` (the item's Tech Level) draws the cost from the crawler pool at
   * that Tech Level or higher; a short pool spends what it has (advisory), and
   * null repairs without paying. A second press on one already whole pays nothing.
   */
  async function repairItem(
    kind: ItemKind,
    itemKey: string,
    payFromTl: number | null,
    cost: number
  ) {
    let whole = false
    const marked = await markPart(itemKey, now => {
      whole = (conditionsOf(now, kind)[itemKey] ?? 'intact') === 'intact'
      return conditionMade(now, kind, itemKey, 'intact')
    })
    if (marked && !whole && payFromTl !== null && crawler) {
      await writeInTurn(scrapTurn(crawler.id), () => {
        const { scrapPool = {} } = freshEntity(storeState, 'crawler', crawler)
        const { pool } = drawFromPool(scrapPool, payFromTl, cost, { partial: true })
        return storeState.update('crawler', crawler.id, { scrapPool: pool }, LIVE_SHEET_MANUAL)
      })
    }
  }

  /** Quirk / Appearance / Description field save: trimmed, blank clears it. */
  function saveQuirk(next: string) {
    write({ quirk: next.trim() || undefined })
  }

  function saveAppearance(next: string) {
    write({ appearance: next.trim() || undefined })
  }

  function saveDescription(next: string) {
    write({ description: next.trim() || undefined })
  }

  return {
    patchMech,
    patchFor: (fields, did) => write(fields, liveSheetFor(did)),
    overrideMechMax,
    addItem,
    removeItem,
    setItemCondition,
    setItemUses,
    repairItem,
    saveQuirk,
    saveAppearance,
    saveDescription,
    warnings: softWarnings.warnings,
    warningSubtitle,
    cancelBuildEdit: () => {
      softWarnings.fixIt()
      setWarningSubtitle(null)
    },
    confirmBuildEdit: () => {
      const remove = confirming.current
      softWarnings.fixIt()
      remove?.()
      setWarningSubtitle(null)
    }
  }
}
