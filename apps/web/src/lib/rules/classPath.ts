/**
 * The consequences of a class change — implied origin, foreclosed hybrids,
 * sealed trees, the `originClassRef` patch — and the grouping and copy the
 * live sheet's Change Class picker shows them in. Advancement rules built on
 * the reference's primitives; Core vs Advanced/Hybrid is the reference's own
 * `isCoreClass` / `isBaseAdvancedClass`.
 *
 * Not one flat list of all eleven classes, which would offer a Hacker three
 * hybrids they cannot reach and say nothing about what changing would cost:
 * this shapes the list by the ring.
 *
 * ## Free Edit, so nothing is removed
 *
 * Every class stays selectable ([ADR-021](../../../../../docs/architecture/surfaces.md):
 * the sheet does not gate). Unreachable destinations are demoted and labelled,
 * not withheld — they are not INERT, they simply cost one extra question, which
 * is why they are dimmed rather than filtered the way an option that would do
 * nothing should be.
 *
 * ## The origin usually needs no asking
 *
 * The pilot's CURRENT class is the origin. A Hacker who picks Cyborg came from
 * Hacker — that is what they were a moment ago — so the second fact is captured
 * by the act of changing rather than by a prompt. Only three cases need asking:
 * an off-ring hybrid, a pilot who is already a hybrid, and a pilot whose class
 * resolves to nothing.
 */

import type { RefClass } from 'salvageunion-reference'
import { isBaseAdvancedClass, isCoreClass, SalvageUnionReference } from 'salvageunion-reference'
import type { AdvancementOption } from 'salvageunion-reference/rules'
import {
  advancementOptionsFor,
  enrichPilotSnapshot,
  liveAdvancementDataset,
  originsForHybrid,
  resolveAdvancementTrees
} from 'salvageunion-reference/rules'
import { libRulesCopy } from '../../messages/lib-rules'

type ClassPathGroupKind = 'reachable' | 'core' | 'off-ring'

type ClassPathOption = {
  /** The class record to select. */
  cls: RefClass
  /** Short caption: how this destination is reached, or why it is demoted. */
  note?: string
  /** True for the pilot's current class. */
  current: boolean
}

export type ClassPathGroup = {
  kind: ClassPathGroupKind
  label: string
  options: ClassPathOption[]
}

/** The Gain / Lose / Keep ledger for a pending selection. */
export type ClassPathConsequence = {
  /** e.g. 'Hacker → Cyborg', or just the class name when not advancing. */
  title: string
  gain: readonly string[]
  lose: readonly string[]
  keep: readonly string[]
  /** The origin that will be recorded, when one is implied. */
  impliedOrigin?: string
  /** True when the player must be asked which Core class they came from. */
  needsOrigin: boolean
  /** The Core classes to offer when `needsOrigin`. */
  originChoices: readonly string[]
  /**
   * What the book asks before an Advanced or Hybrid class is taken (Core Book
   * p.23), and what of it this pilot has not met. Said beside the pick and
   * confirmed once on it (`CLASS_PREREQUISITE`), never a gate. Empty for a
   * Core class, which asks nothing.
   */
  needs: readonly string[]
  missing: readonly string[]
}

/** The Core abilities an Advanced or Hybrid class asks for, and a whole tree's worth of one. */
const CORE_ABILITIES_NEEDED = 6
const TREE_ABILITIES = 3

/** What of the Advanced / Hybrid bar the abilities do not meet, as the rules check counts it. */
function advancedBarMissing(abilities: readonly string[]): string[] {
  const core = enrichPilotSnapshot({ abilities: [...abilities] }).abilities.filter(
    a => a.tier === 'core'
  )
  const perTree = new Map<string, number>()
  for (const a of core) {
    if (a.tree !== undefined) perTree.set(a.tree, (perTree.get(a.tree) ?? 0) + 1)
  }
  const missing: string[] = []
  if (core.length < CORE_ABILITIES_NEEDED)
    missing.push(libRulesCopy('coreAbilitiesOfSix', { count: core.length }))
  if (![...perTree.values()].some(n => n >= TREE_ABILITIES))
    missing.push(libRulesCopy('noCoreTreeComplete'))
  return missing
}

/**
 * Shape the class list around where this pilot can actually go.
 *
 * `reachable` is populated only when the pilot's current class is a Core class
 * that can advance — a pilot who has already advanced has made this choice, and
 * a Salvager never had it.
 */
export function classPathGroups(
  allClasses: readonly RefClass[],
  currentClassRef: string
): ClassPathGroup[] {
  const data = liveAdvancementDataset()
  const current = allClasses.find(c => c.id === currentClassRef)
  const currentName = current?.name
  const options: AdvancementOption[] =
    currentName === undefined ? [] : advancementOptionsFor(data, currentName)

  const reachableNames = new Set(options.filter(o => o.kind === 'hybrid').map(o => o.name))
  const gateByName = new Map(options.map(o => [o.name, o.gateTree]))

  const groups: ClassPathGroup[] = []

  if (reachableNames.size > 0) {
    groups.push({
      kind: 'reachable',
      label: `From ${currentName}`,
      options: allClasses
        .filter(c => reachableNames.has(c.name))
        .map(cls => ({
          cls,
          note: `via ${gateByName.get(cls.name) ?? ''}`,
          current: false
        }))
    })
  }

  groups.push({
    kind: 'core',
    label:
      reachableNames.size > 0 ? libRulesCopy('rehomeToACoreClass') : libRulesCopy('coreClasses'),
    options: allClasses
      .filter(isCoreClass)
      .map(cls => ({ cls, current: cls.id === currentClassRef }))
  })

  const offRing = allClasses.filter(c => isBaseAdvancedClass(c) && !reachableNames.has(c.name))
  if (offRing.length > 0) {
    groups.push({
      kind: 'off-ring',
      label: reachableNames.size > 0 ? libRulesCopy('notOnThisPilotsRing') : 'Advanced / Hybrid',
      options: offRing.map(cls => ({
        cls,
        note: libRulesCopy('asksOrigin'),
        current: cls.id === currentClassRef
      }))
    })
  }

  return groups
}

/**
 * What changing to `pendingRef` would do, phrased for a player.
 *
 * `lose` deliberately names and counts what closes rather than gesturing at it:
 * the player is trading specific future picks, not a mood. `keep` always leads
 * with the retained abilities, because the likeliest misreading of this screen
 * is "do I lose the abilities I already have?" — and the answer is never.
 */
export function classPathConsequence(
  allClasses: readonly RefClass[],
  currentClassRef: string,
  pendingRef: string,
  /** The pilot's abilities, by slug: what `missing` is counted from. */
  abilities: readonly string[] = []
): ClassPathConsequence | undefined {
  const data = liveAdvancementDataset()
  const current = allClasses.find(c => c.id === currentClassRef)
  const pending = allClasses.find(c => c.id === pendingRef)
  if (pending === undefined) return undefined

  if (!isBaseAdvancedClass(pending)) {
    return {
      title: pending.name,
      gain: resolveAdvancementTrees(data, undefined, pending.name).open,
      lose: [],
      keep: [libRulesCopy('everyAbilityAlreadyLearned')],
      needsOrigin: false,
      originChoices: [],
      needs: [],
      missing: []
    }
  }

  const candidates = originsForHybrid(data, pending.name)
  const impliedOrigin =
    current !== undefined && isCoreClass(current) && candidates.includes(current.name)
      ? current.name
      : undefined

  const trees = resolveAdvancementTrees(data, impliedOrigin, pending.name)
  const gate = trees.gate
  const gained = trees.open.filter(t => t !== gate && t !== pending.name)

  // Every hybrid the pilot is NOT choosing, plus their Advanced tree, closes.
  const foreclosed =
    impliedOrigin === undefined
      ? []
      : advancementOptionsFor(data, impliedOrigin)
          .filter(o => o.name !== pending.name)
          .map(o => o.name)

  const lose: string[] = [...foreclosed.map(n => `${n} — forever`)]
  if (trees.sealed.length > 0) {
    lose.push(libRulesCopy('sealNoNewPicks', { trees: trees.sealed.join(' and ') }))
  }

  return {
    title: impliedOrigin === undefined ? pending.name : `${impliedOrigin} → ${pending.name}`,
    gain: [pending.name, ...gained],
    lose,
    keep: [
      libRulesCopy('everyAbilityAlreadyLearnedPermanently'),
      ...(gate === undefined ? [] : [libRulesCopy('staysOpen', { gate })])
    ],
    impliedOrigin,
    needsOrigin: impliedOrigin === undefined,
    originChoices: candidates,
    needs: [libRulesCopy('sixCoreAbilitiesOneTree')],
    missing: advancedBarMissing(abilities)
  }
}

/**
 * The patch a confirmed class change should write.
 *
 * Both fields go in ONE object on purpose: `patchPilot` routes any patch
 * containing `classRef` through the soft-warning confirm, so a second write for
 * the origin would either slip past that gate or leave a row whose class moved
 * and whose origin did not — the unknown-origin state this field exists to
 * prevent.
 *
 * `originClassRef` is the player's answer where they were asked, else the Core
 * class being left: known now, and only guessed at from the abilities later
 * (`hybridOrigin`, for the pilots changed before it was kept). Moving to
 * a Core class clears it: a pilot who is not a hybrid has no origin to record.
 */
export function classChangePatch(
  allClasses: readonly RefClass[],
  pendingRef: string,
  answeredOrigin: string | undefined,
  /** The class being left, by id. */
  from?: string
): { classRef: string; originClassRef?: string | undefined } {
  const pending = allClasses.find(c => c.id === pendingRef)
  if (pending === undefined || !isBaseAdvancedClass(pending)) {
    return { classRef: pendingRef, originClassRef: undefined }
  }
  if (answeredOrigin !== undefined || from === undefined)
    return { classRef: pendingRef, originClassRef: answeredOrigin }
  const implied = classPathConsequence(allClasses, from, pendingRef)?.impliedOrigin
  return { classRef: pendingRef, originClassRef: allClasses.find(c => c.name === implied)?.id }
}

/**
 * The class whose page draws a tree: the class whose Advanced or Legendary
 * tree it is, or the advanceable Core class that owns it (never the Salvager,
 * whose trees span every class). Undefined before the classes load.
 */
export function classDrawingTree(tree: string): RefClass | undefined {
  if (!SalvageUnionReference.isLoaded('classes')) return undefined
  return SalvageUnionReference.Classes.all().find(c => {
    if (c.advancedTree === tree || c.legendaryTree === tree) return true
    const core: readonly string[] = isCoreClass(c) && c.advanceable ? c.coreTrees : []
    return core.includes(tree)
  })
}
