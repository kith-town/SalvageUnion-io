import type { UnitsStore } from '../../replica/units'
/**
 * usePilotSheetActions — every write the pilot Live Sheet can make, in one
 * place.
 *
 * ## Why this is its own file
 *
 * Eleven handlers were interleaved with the derivations and the poster JSX in
 * `PilotSheet`, and each one re-spelled `storeState.update('pilot', pilot.id,
 * …, LIVE_SHEET_MANUAL)` by hand. That repetition is not cosmetic: it is the
 * reason a cross-cutting concern on the write path (the offline refusal in
 * `runWrite`) had to be applied at ~45 call sites across the two sheets. Here
 * there is exactly one.
 *
 * ## The two write helpers, and why there are two
 *
 * - `write(fields, meta?)` — fire-and-forget, rejection handled by `runWrite`.
 *   This is the default and what almost every handler wants.
 * - `writeAwait(fields, meta?)` — returns the promise, so a handler can
 *   sequence something AFTER the write lands (the destroyed-undo toast has to
 *   know the write happened before it offers the undo), or build the next
 *   write on it (`writeInTurn`: the Used marks, the injuries, the equipment).
 *   `handleEquipmentConditionChange`'s callers run it through
 *   `runWrite`, so a refusal is said and the undo toast is never offered for a
 *   change that did not persist.
 *
 * Every handler reads the FRESHEST record via `freshEntity` rather than the
 * render-time prop, so rapid sequential edits (and another tab's write landing
 * between renders) do not stomp each other.
 */

import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { GenericInventoryEntry, Pilot } from 'game-domain/schemas/pilot'
import { useEffect, useRef } from 'react'
import { SalvageUnionReference } from 'salvageunion-reference'
import type { SoftWarning } from 'salvageunion-reference/rules'
import { enrichPilotSnapshot, pilotMaxAP, resolvePoolStart } from 'salvageunion-reference/rules'
import { useSoftWarnings } from '../../components/shared/useSoftWarnings'
import { partnersAsTheyAre } from '../../lib/partnerLookup'
import { inPartnerTurn } from '../../lib/partnerTurn'
import { pilotActivationPatch } from '../../lib/rules/actionPatches'
import { inClosedTree } from '../../lib/rules/classTrees'
import { copyCondition, withCopyCondition } from '../../lib/rules/equipmentCopies'
import type { Injury } from '../../lib/rules/injuries'
import { withoutInjury } from '../../lib/rules/injuries'
import { isPartnerEquipment, pilotPartnerSeeds, syncPartners } from '../../lib/rules/partnerGrants'
import { resolveEquipment } from '../../lib/rules/pilotInventory'
import { pilotRuleBreaks, ruleBreaksMade } from '../../lib/rules/ruleBreaks'
import { abilityTrainingCost } from '../../lib/rules/training'
import { landed, runWrite } from '../../lib/runWrite'
import { pilotTurn, writeInTurn } from '../../lib/writeInTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libRulesCopy } from '../../messages/lib-rules'
import { LIVE_SHEET_MANUAL, LIVE_SHEET_OVERRIDE } from '../../replica/provenance'
import type { ChangeMeta, UnitsState } from '../../replica/units'
import { takeBack } from './changeLog.model'
import { destroyedUndoToast } from './destroyedUndoToast.model'
import { changedFields, freshEntity } from './freshEntity.model'
import { buildBreakToast, overLine, ruleBreakToast } from './ruleBreakToast.model'
import type { SheetPatch } from './sheetViewProps.model'
import type { UsedTraitKey } from './UsedChip'
import { undoToast } from './undoToast.model'

/** The injuries (`<pilot id>:<severity>:<note>:<twin>`) whose × was pressed and not yet answered. */
const healing = new Set<string>()

/** The equipment (`<pilot id>:<slug>`) being taken off and not yet answered. */
const unequipping = new Set<string>()

type PilotSheetActionsOptions = {
  pilot: Pilot
  /** Injectable store hook — forwarded to `useSoftWarnings`. */
  store: UnitsStore
  storeState: UnitsState
  /**
   * The pilot's effective crawler Tech Level (`resolveEffectiveCrawlerLevel`),
   * so a Spend AP on an unset pool starts from the same max the sheet shows.
   */
  crawlerTechLevel?: number
}

export type PilotSheetActions = {
  patchPilot: SheetPatch
  overridePilotMax: (fields: Partial<Pilot>) => void
  toggleUsed: (key: UsedTraitKey, next: boolean) => void
  handleConditionsChange: (next: string[]) => void
  addInjury: (injury: Injury) => void
  /** Heal one injury; `twin` says which chip of those that read the same was pressed. */
  removeInjury: (injury: Injury, twin: number) => void
  toggleAbility: (slug: string) => void
  /** Add an ability and pay its Training Points in the one write. */
  trainAbility: (slug: string) => void
  /** Take back an ability bought in this visit, its Training Points with it (r5 C1). */
  untrainAbility: (slug: string, refund: number) => void
  toggleEquipment: (slug: string) => void
  /** One copy's condition (r6 E16): `copy` of `count` of that slug; the first of one by default. */
  handleEquipmentConditionChange: (
    slug: string,
    next: ItemCondition,
    copy?: number,
    count?: number
  ) => Promise<void>
  handleUsesChange: (slug: string, next: number) => void
  handleSpendAP: (cost: number) => void
  handleAbilityUsedChange: (slug: string, next: boolean) => void
  handleGenericInventoryChange: (next: GenericInventoryEntry[]) => void
}

export function usePilotSheetActions({
  pilot,
  store,
  storeState,
  crawlerTechLevel
}: PilotSheetActionsOptions): PilotSheetActions {
  // Soft warnings (ADR-021) on BUILD edits only — ability add/remove
  // and the class change. Advisory, never blocking, and never asked first (r3
  // B5): the edit saves, and where it breaks a rule one line says which and
  // offers Undo, as the mech's Manage Systems does. Vitals/live-play writes
  // (HP, AP, TP, conditions, uses, Spend AP) deliberately bypass this — they
  // are transient state, not the build these rules evaluate.
  // `enrichPilotSnapshot` is REQUIRED: Pilot.abilities is a slug array, and the
  // tier/tree checks need the resolved ability structs.
  const softWarnings = useSoftWarnings({
    entityType: 'pilot',
    entityId: pilot.id,
    toSnapshot: p => enrichPilotSnapshot(p),
    store
  })

  /** Whether the sheet is still open, for what a queued write would say. */
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  /** Freshest pilot record from the store, falling back to the render prop. */
  function freshPilot(): Pilot {
    return freshEntity(storeState, 'pilot', pilot)
  }

  /** Where an edit takes the inventory over its slots, or further over. */
  function slotsBroken(fields: Partial<Pilot>) {
    const before = freshPilot()
    return ruleBreaksMade(pilotRuleBreaks(before), pilotRuleBreaks({ ...before, ...fields }))
  }

  /**
   * Send a patch in turn with the companions' own writes, so the edits land in
   * the order they were made. One that grants or retires a companion takes each
   * other as those writes left it, never its SP, EP, Heat or cargo of before.
   */
  function send(fields: Partial<Pilot>, meta: ChangeMeta): Promise<unknown> {
    return inPartnerTurn(pilot.id, () => {
      const { partners } = fields
      const patch =
        partners === undefined
          ? fields
          : { ...fields, partners: partnersAsTheyAre(freshPilot().partners, partners) }
      return storeState.update('pilot', pilot.id, patch, meta)
    })
  }

  /**
   * The one fire-and-forget write on this sheet — see the header note. A write
   * that takes the inventory over its slots, or further over, still saves, and
   * says so as it does (R71).
   */
  function write(fields: Partial<Pilot>, meta: ChangeMeta = LIVE_SHEET_MANUAL): void {
    if ('equipment' in fields || 'genericInventory' in fields) sayRuleBreaks(fields)
    runWrite(() => send(fields, meta))
  }

  /** Say what an inventory write takes over its slots. */
  function sayRuleBreaks(fields: Partial<Pilot>): void {
    ruleBreakToast(pilot.id, slotsBroken(fields))
  }

  /** The one awaited write on this sheet — see the header note. */
  function writeAwait(
    fields: Partial<Pilot>,
    meta: ChangeMeta = LIVE_SHEET_MANUAL
  ): Promise<unknown> {
    return send(fields, meta)
  }

  /**
   * Save a build patch at once. `extra` is what it breaks that no rules check
   * reads off the sheet (an ability added free with too few Training Points).
   * Answers whether it broke a rule: then its line carries the Undo, which
   * writes the patch's fields back as they were.
   */
  function saveBuildEdit(
    fields: Partial<Pilot>,
    extra: SoftWarning[] = []
  ): Promise<boolean> | null {
    const before: Partial<Pilot> = freshPilot()
    const broken = [
      ...[...extra, ...softWarnings.preview(fields)].map(warning => warning.message),
      // An ability can bring gear that takes slots (Auto-Turret).
      ...slotsBroken(fields).map(overLine)
    ]
    const saved = landed(() => send(fields, LIVE_SHEET_MANUAL))
    if (broken.length === 0) return saved
    const prior = Object.fromEntries(
      Object.keys(fields).map(key => [key, before[key as keyof Pilot]])
    )
    buildBreakToast(pilot.id, broken, () => write(prior))
    return null
  }

  /**
   * Partial merge on this pilot, reading the freshest record when needed.
   *
   * A `classRef` change is a BUILD edit (it can trip CLASS_PREREQUISITE —
   * switching to an Advanced/Hybrid specialisation without the 6-core gate),
   * so it routes through the soft-warning flow. Every other field here
   * (vitals, TP, identity text) writes straight through.
   */
  const patchPilot: SheetPatch = input => {
    const fields = typeof input === 'function' ? input(freshPilot()) : input
    if ('classRef' in fields) {
      saveBuildEdit(fields)
      return
    }
    write(fields)
  }

  // Cap overrides (ADR-022, Free Edit): pin HP/AP maxima as an absolute
  // `max*Override`; the gauge shows "overridden from N" + a revert. Tagged
  // `override` for the Change Log. Callers normalise the pin with `pinFor`
  // (a pin equal to the derivation is written as none); a commit that changes
  // nothing — the number already shown, re-entered — is not written at all.
  const overridePilotMax = (fields: Partial<Pilot>) => {
    const changed = changedFields(freshPilot(), fields)
    if (changed) write(changed, LIVE_SHEET_OVERRIDE)
  }

  /** Toggle one of the once-per-Downtime used flags. */
  function toggleUsed(key: UsedTraitKey, next: boolean) {
    runWrite(() =>
      writeInTurn(pilotTurn(pilot.id), () =>
        writeAwait({ usedToggles: { ...(freshPilot().usedToggles ?? {}), [key]: next } })
      )
    )
  }

  /** Persist the full conditions list (flat string set, no partial merge). */
  function handleConditionsChange(next: string[]) {
    write({ conditions: next })
  }

  /** Take an injury, or heal one: Max HP follows (Core Book p.241). */
  function changeInjuries(next: (from: Injury[]) => Injury[]): Promise<unknown> {
    return writeInTurn(pilotTurn(pilot.id), () =>
      writeAwait({ injuries: next(freshPilot().injuries ?? []) })
    )
  }
  function addInjury(injury: Injury) {
    runWrite(() => changeInjuries(from => [...from, injury]))
  }
  function removeInjury(injury: Injury, twin: number) {
    // A second press on a chip still leaving never heals its twin.
    const mine = `${pilot.id}:${injury.severity}:${injury.note}:${twin}`
    if (healing.has(mine)) return
    healing.add(mine)
    runWrite(() =>
      changeInjuries(from => withoutInjury(from, injury)).finally(() => healing.delete(mine))
    )
  }

  // Collection add/remove (unified edit language archetype B) — always
  // available, writes through on toggle (The app auto-saves; no Save button).
  // Reads the FRESHEST record so rapid toggles in the picker grid don't race
  // the async store write.
  // Advisory only (soft warnings), never rule-GATED: the cap, tree order and
  // the Advanced/Legendary prerequisites are said as the edit saves, with Undo.
  function toggleAbility(slug: string, pay = false, refund = 0) {
    const current = freshPilot()
    const removing = current.abilities.includes(slug)
    const price = removing ? 0 : (abilityTrainingCost(slug) ?? 0)
    const cost = pay ? price : 0
    const left = current.trainingPoints ?? 0
    const name = SalvageUnionReference.Abilities.getBySlug(slug)?.name ?? slug
    // Added free with too few Training Points to train it (Core Book p.224):
    // said as it saves, never refused.
    const unpaid = !pay && price > left
    const closed = !removing && inClosedTree(current.classRef, slug)
    const abilities = removing
      ? current.abilities.filter(a => a !== slug)
      : [...current.abilities, slug]
    const saved = saveBuildEdit(
      {
        abilities,
        // An ability is what grants a companion, and how many: Auto-Turret
        // fields the turret, Mecha Packmaster (whose `grants` lists Mecha
        // Companion twice) a second companion, and dropping it retires one.
        partners: syncPartners(current.partners, pilotPartnerSeeds(current.equipment, abilities)),
        // Training it pays its Training Points with the add (Core Book p.224).
        ...(cost > 0 ? { trainingPoints: Math.max(0, (current.trainingPoints ?? 0) - cost) } : {}),
        // Taken back in the visit that bought it: its points come back (r5 C1).
        ...(removing && refund > 0
          ? { trainingPoints: (current.trainingPoints ?? 0) + refund }
          : {})
      },
      [
        ...(closed
          ? [
              {
                code: 'CLOSED_TREE',
                message: libRulesCopy('closedToThisClass'),
                severity: 'warn' as const
              }
            ]
          : []),
        ...(unpaid
          ? [
              {
                code: 'TRAINING_POINTS_SHORT',
                message: buildSheetCopy('costsTpPilotHas', { name, cost: price, left }),
                severity: 'warn' as const
              }
            ]
          : [])
      ]
    )
    // A clean removal offers Undo: the abilities and partners as they were.
    if (saved && removing) {
      // Its own Undo (r4 E3): this ability back on the sheet as it is by then.
      undoToast(
        buildSheetCopy('removedName', { name }),
        () =>
          write(
            takeBack(freshPilot(), current, {
              abilities,
              partners: syncPartners(
                current.partners,
                pilotPartnerSeeds(current.equipment, abilities)
              ),
              // A refund taken back is spent again.
              ...(refund > 0 ? { trainingPoints: (current.trainingPoints ?? 0) + refund } : {})
            })
          ),
        pilot.id,
        { stack: true, landed: saved }
      )
    }
  }

  /**
   * Equip / unequip, granting or revoking a partner in the SAME write.
   *
   * Auto-Turret, Survey Drone and Mecha Companion are not inventory: each is a
   * statted partner that renders in place of its equipment card (ADR-028). An
   * ability grants it, or an older record's equipment slug does; losing both
   * takes the partner with it, the only lifecycle a partner has, which is why no
   * card offers a bare "remove" of its own.
   */
  function toggleEquipment(slug: string) {
    // What the press asked for, settled now: a second press on the same button
    // before the first is answered asks for the same thing, not its reverse.
    const removing = freshPilot().equipment.includes(slug)
    const mine = `${pilot.id}:${slug}`
    if (removing && unequipping.has(mine)) return
    const inTurn = (next: (current: Pilot) => Partial<Pilot> | undefined) =>
      writeInTurn(pilotTurn(pilot.id), async () => {
        const fields = next(freshPilot())
        if (fields === undefined) return
        // A write that waited its turn may start after the player has left.
        if (fields.equipment && onScreen.current) sayRuleBreaks(fields)
        await writeAwait(fields)
      })
    let done: { before: Pilot; wrote: Partial<Pilot> } | undefined
    const toggle = (current: Pilot) => {
      if (current.equipment.includes(slug) !== removing) return undefined
      const equipment = removing
        ? current.equipment.filter(e => e !== slug)
        : [...current.equipment, slug]
      const wrote: Partial<Pilot> = {
        equipment,
        ...(isPartnerEquipment(slug)
          ? {
              partners: syncPartners(
                current.partners,
                pilotPartnerSeeds(equipment, current.abilities)
              )
            }
          : {})
      }
      done = { before: current, wrote }
      return wrote
    }
    if (removing) unequipping.add(mine)
    const off = landed(() => inTurn(toggle).finally(() => unequipping.delete(mine)))
    // Said at the press, not the write's turn, so the line leaves with the sheet.
    if (removing) {
      const name = SalvageUnionReference.Equipment.getBySlug(slug)?.name ?? slug
      undoToast(
        buildSheetCopy('removedName', { name }),
        () => runWrite(() => inTurn(now => done && takeBack(now, done.before, done.wrote))),
        pilot.id,
        { stack: true, landed: off }
      )
    }
  }

  async function handleEquipmentConditionChange(
    slug: string,
    next: ItemCondition,
    copy = 1,
    count = 1
  ) {
    const prev = freshPilot().equipmentConditions
    const prevCondition = copyCondition(prev, slug, copy, count)
    await writeAwait({ equipmentConditions: withCopyCondition(prev, slug, copy, count, next) })
    // Landing on 'destroyed' offers a one-tap Undo (mis-tap mid-combat).
    if (next === 'destroyed' && prevCondition !== 'destroyed') {
      const name = resolveEquipment(slug)?.name ?? slug
      destroyedUndoToast(name, () => {
        runWrite(() => handleEquipmentConditionChange(slug, prevCondition, copy, count))
      })
    }
  }

  function handleUsesChange(slug: string, next: number) {
    const prev = freshPilot().equipmentUses ?? {}
    write({ equipmentUses: { ...prev, [slug]: next } })
  }

  function handleSpendAP(cost: number) {
    const p = freshPilot()
    // Spent from the stored value, not the clamped display (`resolvePoolStart`).
    const current = resolvePoolStart(p.currentAP, pilotMaxAP({ ...p, crawlerTechLevel }))
    const patch = pilotActivationPatch({ apCost: cost, currentAP: current })
    if (patch.currentAP === undefined || patch.currentAP === current) return
    write(patch)
  }

  function handleAbilityUsedChange(slug: string, next: boolean) {
    const prev = new Set(freshPilot().usedAbilities ?? [])
    if (next) {
      prev.add(slug)
    } else {
      prev.delete(slug)
    }
    write({ usedAbilities: Array.from(prev) })
  }

  function handleGenericInventoryChange(next: GenericInventoryEntry[]) {
    const before = freshPilot().genericInventory ?? []
    sayRuleBreaks({ genericInventory: next })
    const saved = landed(() => writeAwait({ genericInventory: next }))
    if (next.length < before.length) {
      const gone = before.find(entry => !next.some(kept => kept.id === entry.id))
      undoToast(
        buildSheetCopy('removedName', { name: gone?.name ?? buildSheetCopy('item') }),
        () =>
          write(
            takeBack(
              freshPilot(),
              { ...freshPilot(), genericInventory: before },
              { genericInventory: next }
            )
          ),
        pilot.id,
        { stack: true, landed: saved }
      )
    }
  }

  return {
    patchPilot,
    overridePilotMax,
    toggleUsed,
    handleConditionsChange,
    addInjury,
    removeInjury,
    toggleAbility: slug => toggleAbility(slug),
    trainAbility: slug => toggleAbility(slug, true),
    untrainAbility: (slug, refund) => toggleAbility(slug, false, refund),
    toggleEquipment,
    handleEquipmentConditionChange,
    handleUsesChange,
    handleSpendAP,
    handleAbilityUsedChange,
    handleGenericInventoryChange
  }
}
