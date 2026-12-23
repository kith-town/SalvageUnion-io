/**
 * deckActivation — paying for one activation, the single non-destructive
 * bookkeeping write of a resolve (ADR-007; `useActionsDeck` drives it). What
 * is spent follows whose action it is:
 *
 *  - on the pilot's AP: the AP spend (`pilotActivationPatch`), and, for a
 *    carried item with Uses (a First Aid Kit), one Use off the sheet's own
 *    count (`equipmentUses`, r3 L1), said on the Feed too. What the item then
 *    does (how much it heals) is the player's own change: nothing is worked out;
 *  - a companion's: its own EP, Heat and Uses, on its host's record ("uses
 *    the same rules as Mechs": `companionNow`, `replacePartner`);
 *  - the mech's: EP, Hot Heat and Uses (`activationPatch`).
 *
 * Every spend says itself with Undo (chrome K5, `changeUndoToast`): AP, or
 * each of EP, Heat and the action's Uses it moved, and Undo writes back all of
 * them as the spend found them. `onPaid` runs once the
 * spend has landed, or at once where the action spends nothing; `onRefused`
 * where nothing was paid (no unit to pay from, or the write failed).
 *
 * `actionUsesLeft` reads the same counts, so an action's Uses chip says what
 * is left as its sheet does (r4 A2).
 */

import { resolveEffectiveCrawlerLevel } from 'game-domain/crawlerLevel'
import { sameCopies } from 'game-domain/itemCopies'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import {
  mechMaxEP,
  mechMaxHeat,
  pilotMaxAP,
  resolveChassisRef,
  resolveGauge,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import { toast } from '../components/index'
import type { UndoChange } from '../lib/changeUndoToast'
import { changesUndoToast } from '../lib/changeUndoToast'
import type { PlayAction, PlayActionCompanion, PlayActionCurrency } from '../lib/rules/actionList'
import { isAreaSalvage } from '../lib/rules/actionList'
import { activationPatch, pilotActivationPatch } from '../lib/rules/actionPatches'
import type { MechItemEconomy } from '../lib/rules/mechItems'
import { itemUsesRemaining } from '../lib/rules/mechItems'
import { partnerDerivedStats, partnerTechLevel } from '../lib/rules/partnerStats'
import { equipmentMaxUses, resolveEquipment } from '../lib/rules/pilotInventory'
import { runWrite } from '../lib/runWrite'
import { loadoutTurn, writeInTurn } from '../lib/writeInTurn'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import type { ChangeMeta } from '../replica/provenance'
import { PLAY_TXN, PLAY_UNDO, playTxn } from '../replica/provenance'
import { companionVitalNow, writeCompanion } from './companionWrites.model'
import type { PlayStore } from './play.model'
import { recordPlayChange } from './playRolls.model'

/** Whose numbers an activation reads and writes. */
export type ActivationUnits = {
  store: PlayStore
  pilot: Pilot | null | undefined
  /** The boarded mech; null on foot with none. */
  mech: Mech | null
  /** The pilot's crawler: its Tech Level raises max AP and a companion's maxima. */
  crawler: Crawler | null | undefined
  /**
   * A surface other than Play that spends (the sheet's Roll): how the Change
   * Log names its writes, by the action. It says the spend itself, so there is
   * no toast and no line on Play's Feed.
   */
  as?: ((did: string) => ChangeMeta) | undefined
}

/**
 * A companion as its host's record holds it now, with its EP and Heat maxima:
 * its actions spend its own EP, make its own Heat and tick its own Uses.
 */
export function companionNow(
  { store, pilot, crawler }: ActivationUnits,
  companion: PlayActionCompanion
) {
  const host =
    companion.host.kind === 'pilot'
      ? store.get('pilot', companion.host.id)
      : store.get('mech', companion.host.id)
  const partner = host?.partners?.find(p => p.id === companion.id)
  if (!host || !partner) return null
  const techLevel = partnerTechLevel(
    partner,
    companion.host.kind === 'pilot' && pilot
      ? resolveEffectiveCrawlerLevel(pilot, crawler)
      : undefined
  )
  const max = partnerDerivedStats(partner, techLevel)
  return {
    host,
    partner,
    maxEP: max.energyPoints,
    heatCap: max.heatCapacity,
    // Where its − / + is heading, so the cap counts a step still on its way.
    currentHeat: companionVitalNow(companion.id, 'currentHeat', resolveGauge(partner.currentHeat))
  }
}

/** Pay one activation of `action` in `currency`, spending `economy`. */
export function payActivation(
  units: ActivationUnits,
  action: PlayAction,
  currency: PlayActionCurrency,
  economy: MechItemEconomy,
  onPaid: () => void,
  onRefused: () => void = () => undefined
): void {
  if (currency === 'AP') payPilot(units, action, economy, onPaid, onRefused)
  else if (action.companion)
    payCompanion(units, action, action.companion, economy, onPaid, onRefused)
  else payMech(units, action, economy, onPaid, onRefused)
}

/** Where an EP action's item keeps its Uses: its own copy's key. */
const usesKey = (action: PlayAction): string => action.itemKey ?? action.slug

/**
 * The Uses an action has left and counts from, as one activation of it in
 * `currency` would tick them; null where it counts none.
 */
export function actionUsesLeft(
  units: ActivationUnits,
  action: PlayAction,
  currency: PlayActionCurrency = action.currency
): { left: number; max: number } | null {
  if (currency === 'AP') {
    const max = gearMaxUses(action, action.economy)
    if (max <= 0 || !units.pilot) return null
    const fresh = units.store.get('pilot', units.pilot.id) ?? units.pilot
    return { left: itemUsesRemaining(max, fresh.equipmentUses?.[action.slug]), max }
  }
  const max = action.economy.maxUses
  if (max <= 0) return null
  if (action.companion) {
    const now = companionNow(units, action.companion)
    return now
      ? { left: itemUsesRemaining(max, now.partner.itemUses?.[usesKey(action)]), max }
      : null
  }
  if (!units.mech) return null
  const fresh = units.store.get('mech', units.mech.id) ?? units.mech
  return { left: itemUsesRemaining(max, fresh.itemUses?.[usesKey(action)]), max }
}

/**
 * What an activation is paid in before the player picks: its own currency, but
 * Area Salvage costs "1 AP for a Pilot or 1 EP in a Mech" (p.248). `aboard` is
 * in a mech that can act.
 */
export function chargedCurrency(action: PlayAction, aboard: boolean): PlayActionCurrency {
  return aboard && isAreaSalvage(action.action) ? 'EP' : action.currency
}

/** What `currency`'s pool holds now for `action`: the pilot's AP, or the mech's or companion's EP; null with no unit to pay. */
function poolLeft(
  units: ActivationUnits,
  action: PlayAction,
  currency: PlayActionCurrency
): number | null {
  const { store, pilot, crawler } = units
  if (currency === 'AP') {
    if (!pilot) return null
    const fresh = store.get('pilot', pilot.id) ?? pilot
    return resolvePoolStart(
      fresh.currentAP,
      pilotMaxAP({ ...fresh, crawlerTechLevel: resolveEffectiveCrawlerLevel(fresh, crawler) })
    )
  }
  if (action.companion) {
    const now = companionNow(units, action.companion)
    return now && resolvePoolStart(now.partner.currentEP, now.maxEP)
  }
  if (!units.mech) return null
  const fresh = store.get('mech', units.mech.id) ?? units.mech
  return resolvePoolStart(fresh.currentEP, mechMaxEP(fresh, resolveChassisRef(fresh.chassisRef)))
}

/**
 * Why an activation cannot be paid for: more AP or EP than its pool holds, or
 * no Uses left ("blocking an action whose resources are short", surfaces.md
 * §3). Null while it can.
 */
export function activationShort(
  units: ActivationUnits,
  action: PlayAction,
  currency: PlayActionCurrency = action.currency,
  cost: number = action.economy.epCost
): string | null {
  const left = cost > 0 ? poolLeft(units, action, currency) : null
  if (left !== null && left < cost)
    return playActionsCopy('needsMore', { cost, pool: currency, left })
  return actionUsesLeft(units, action, currency)?.left === 0 ? playActionsCopy('noUsesLeft') : null
}

/** The HP an action's text gives back ("regains 3 Hit Points", "heals … up to 10 HP"); null where it heals nothing. */
export function healsHp(action: PlayAction): number | null {
  for (const block of action.action.content ?? []) {
    if (typeof block.value !== 'string') continue
    const healed = /\b(?:regains|heals\b[^.]*?\bup to) (\d+) (?:HP|Hit Points)\b/.exec(block.value)
    if (healed) return Number(healed[1])
  }
  return null
}

function payPilot(
  { store, pilot, crawler, as }: ActivationUnits,
  action: PlayAction,
  economy: MechItemEconomy,
  onPaid: () => void,
  onRefused: () => void
) {
  if (!pilot) return onRefused()
  const fresh = store.get('pilot', pilot.id) ?? pilot
  // An unrecorded live stat means UNSPENT, not empty: a pilot who has never
  // spent AP is at full AP. The stored value stays authoritative when
  // present: never clamp it here, since an unresolved ref makes the max 0.
  const before = resolvePoolStart(
    fresh.currentAP,
    pilotMaxAP({ ...fresh, crawlerTechLevel: resolveEffectiveCrawlerLevel(fresh, crawler) })
  )
  const patch: Partial<Pilot> = pilotActivationPatch({ apCost: economy.epCost, currentAP: before })
  // A carried item with Uses: one off the count the sheet's inventory shows (r3 L1).
  const maxUses = gearMaxUses(action, economy)
  const usesBefore =
    maxUses > 0 ? Math.min(fresh.equipmentUses?.[action.slug] ?? maxUses, maxUses) : 0
  if (usesBefore > 0)
    patch.equipmentUses = { ...fresh.equipmentUses, [action.slug]: usesBefore - 1 }
  if (Object.keys(patch).length === 0) {
    onPaid()
    return
  }
  // The resolve moves on to Roll only once the spend has landed.
  const meta = (as ?? playTxn)(action.name)
  runWrite(() => store.update('pilot', pilot.id, patch, meta), onPaid, onRefused)
  if (as) return
  const changes: UndoChange[] = []
  if (typeof patch.currentAP === 'number' && patch.currentAP !== before)
    changes.push({ key: 'currentAP', label: 'AP', from: before, to: patch.currentAP })
  if (usesBefore > 0) {
    changes.push({
      key: 'equipmentUses',
      label: playCopy('uses'),
      from: usesBefore,
      to: usesBefore - 1
    })
    recordPlayChange(
      `${playCopy('usedAction', { name: action.name })} · ${playCopy('uses')} ${usesBefore}→${usesBefore - 1}`
    )
  }
  if (changes.length === 0) return
  changesUndoToast({
    // An AP-only spend keeps the AP's own line; gear with Uses has the activation's.
    id: usesBefore > 0 ? `pilot:${pilot.id}:activation` : `pilot:${pilot.id}:currentAP`,
    did: playCopy('usedAction', { name: action.name }),
    changes,
    undo: start => {
      // Read again, so Undo never drops a count another item moved since.
      const now = store.get('pilot', pilot.id) ?? fresh
      const fields: Partial<Pilot> = {}
      if (start.currentAP !== undefined) fields.currentAP = start.currentAP
      if (start.equipmentUses !== undefined) {
        fields.equipmentUses = { ...now.equipmentUses, [action.slug]: start.equipmentUses }
        recordPlayChange(
          `${playCopy('undoOf', { name: action.name })} · ${playCopy('uses')} ${usesBefore - 1}→${start.equipmentUses}`
        )
      }
      runWrite(() => store.update('pilot', pilot.id, fields, PLAY_UNDO))
    }
  })
}

/**
 * The Uses a pilot's carried item counts, as its sheet's inventory does
 * (`equipmentMaxUses`): 0 for anything but gear whose action spends a Use.
 */
function gearMaxUses(action: PlayAction, economy: MechItemEconomy): number {
  if (action.kind !== 'equipment' || economy.maxUses <= 0) return 0
  return equipmentMaxUses(resolveEquipment(action.slug)) ?? economy.maxUses
}

function payCompanion(
  units: ActivationUnits,
  action: PlayAction,
  companion: PlayActionCompanion,
  economy: MechItemEconomy,
  onPaid: () => void,
  onRefused: () => void
) {
  const now = companionNow(units, companion)
  if (!now) return onRefused()
  // From where its − / + is heading, so a step still on its way is not put back.
  const before = companionVitalNow(
    companion.id,
    'currentEP',
    resolvePoolStart(now.partner.currentEP, now.maxEP)
  )
  const heat = now.currentHeat
  // The deck drew before that step: the cap is asked again as it is paid.
  if (economy.heat > 0 && heat + economy.heat > now.heatCap) {
    toast(playCopy('activatingWouldExceed'))
    return onRefused()
  }
  const patch = activationPatch({
    itemKey: usesKey(action),
    economy,
    currentEP: before,
    currentHeat: heat,
    heatCap: now.heatCap,
    prevUses: now.partner.itemUses
  })
  if (Object.keys(patch).length === 0) {
    onPaid()
    return
  }
  // Each write reads the host again, so a refund never drops a later change.
  const write = (fields: typeof patch) =>
    writeCompanion(() => units.store, companion, fields, units.as?.(action.name) ?? PLAY_TXN)
  runWrite(() => write(patch), onPaid, onRefused)
  if (units.as) return
  activationUndo({
    // Its host's row holds it, in `partners`.
    id: `${companion.host.kind}:${companion.host.id}:partners:${companion.id}`,
    prefix: `${companion.name} `,
    action,
    patch,
    before: { currentEP: before, currentHeat: heat, itemUses: now.partner.itemUses },
    maxUses: economy.maxUses,
    write: fields => {
      const fresh = companionNow(units, companion)
      const moved = fresh !== null && !sameCopies(fresh.partner, now.partner, usesKey(action))
      return write(fields(moved ? null : fresh?.partner.itemUses))
    }
  })
}

/** What an activation's patch touched, as it stood before. */
type ActivationBefore = {
  currentEP: number
  currentHeat: number
  itemUses: Record<string, number> | undefined
}

/**
 * The activation's Undo line (chrome K5): every number its patch moved (EP,
 * Heat, the action's Uses), and an Undo that writes each one back as it was.
 * An action that costs only Heat or Uses says itself too.
 */
function activationUndo({
  id,
  prefix,
  action,
  patch,
  before,
  maxUses,
  write
}: {
  id: string
  /** Whose numbers, said before each label: a companion's name. */
  prefix: string
  action: PlayAction
  patch: Partial<Mech>
  before: ActivationBefore
  maxUses: number
  /** Writes the fields made from the unit's Uses as they are now; null once the item's copies have moved. */
  write: (
    fields: (usesNow: Record<string, number> | null | undefined) => Partial<Mech>
  ) => Promise<unknown>
}) {
  const changes: UndoChange[] = []
  if (typeof patch.currentEP === 'number')
    changes.push({
      key: 'currentEP',
      label: `${prefix}${playCopy('ep2')}`,
      from: before.currentEP,
      to: patch.currentEP
    })
  if (typeof patch.currentHeat === 'number')
    changes.push({
      key: 'currentHeat',
      label: `${prefix}${playCopy('heat')}`,
      from: before.currentHeat,
      to: patch.currentHeat
    })
  const usesTo = patch.itemUses?.[usesKey(action)]
  if (typeof usesTo === 'number')
    changes.push({
      key: 'itemUses',
      label: `${prefix}${playCopy('uses')}`,
      from: Math.min(before.itemUses?.[usesKey(action)] ?? maxUses, maxUses),
      to: usesTo
    })
  if (changes.length === 0) return
  changesUndoToast({
    id,
    did: playCopy('usedAction', { name: action.name }),
    changes,
    undo: start =>
      runWrite(() =>
        write(usesNow => {
          const fields: Partial<Mech> = {}
          if (start.currentEP !== undefined) fields.currentEP = start.currentEP
          if (start.currentHeat !== undefined) fields.currentHeat = start.currentHeat
          if (start.itemUses !== undefined && usesNow !== null)
            fields.itemUses = { ...usesNow, [usesKey(action)]: start.itemUses }
          return fields
        })
      )
  })
}

function payMech(
  { store, mech, as }: ActivationUnits,
  action: PlayAction,
  economy: MechItemEconomy,
  onPaid: () => void,
  onRefused: () => void
) {
  // EP is the mech's: only a boarded deck offers it.
  if (!mech) return onRefused()
  const chassis = resolveChassisRef(mech.chassisRef)
  const fresh = store.get('mech', mech.id) ?? mech
  // Unrecorded EP means a mech that has never spent any: full, not empty.
  const readsOf = (now: Mech): ActivationBefore => ({
    currentEP: resolvePoolStart(now.currentEP, mechMaxEP(now, chassis)),
    currentHeat: resolveGauge(now.currentHeat),
    itemUses: now.itemUses
  })
  const spentOff = (now: Mech) => {
    const { itemUses: prevUses, ...reads } = readsOf(now)
    const heatCap = mechMaxHeat(now, chassis)
    return activationPatch({ itemKey: usesKey(action), economy, ...reads, heatCap, prevUses })
  }
  if (Object.keys(spentOff(fresh)).length === 0) {
    onPaid()
    return
  }
  // The Uses are kept by each copy's key: written in the loadout's turn, which moves them.
  const inTurn = (write: (now: Mech, stands: boolean) => Promise<unknown>) =>
    writeInTurn(loadoutTurn(mech.id), async () => {
      const now = store.get('mech', mech.id) ?? fresh
      return write(now, sameCopies(now, fresh, usesKey(action)))
    })
  const pay = () =>
    inTurn((now, stands) => {
      const { itemUses, ...rest } = spentOff(now)
      const patch = stands && itemUses !== undefined ? { ...rest, itemUses } : rest
      const written = store.update('mech', mech.id, patch, (as ?? playTxn)(action.name))
      // Said as it is paid, from what it was paid off: a press before it may have moved the numbers.
      if (!as) sayWithUndo(patch, readsOf(now))
      return written
    })
  const sayWithUndo = (patch: Partial<Mech>, before: ActivationBefore) =>
    activationUndo({
      id: `mech:${mech.id}:activation`,
      prefix: '',
      action,
      patch,
      before,
      maxUses: economy.maxUses,
      write: fields =>
        inTurn((now, stands) =>
          store.update('mech', mech.id, fields(stands ? now.itemUses : null), PLAY_UNDO)
        )
    })
  runWrite(pay, onPaid, onRefused)
}
