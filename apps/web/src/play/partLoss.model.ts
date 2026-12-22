/**
 * A System or Module a roll destroys (Core Book pp.235, 240; We Were Here
 * First pp.78-79): the table says one is lost, never which, so Play asks and
 * the player marks it (surfaces §3: a roll that implies destruction surfaces
 * the choice and changes nothing by itself). What is still to be chosen waits
 * here, by Mech, until `PartLossAsk` answers it. In memory, as a Down unit's
 * notice is.
 */

import { copyKeys } from 'game-domain/itemCopies'
import type { Mech } from 'game-domain/schemas/mech'
import { useSyncExternalStore } from 'react'
import { resultForTable, SalvageUnionReference } from 'salvageunion-reference'
import type { HeatCheckEffect } from 'salvageunion-reference/rules'
import {
  itemEconomy,
  itemUsesRemaining,
  resolveModule,
  resolveSystem
} from '../lib/rules/mechItems'

export type LostKind = 'system' | 'module'

/** One part a roll destroys: which roll's it is by its id, and whose. */
export type Loss = { id: number; mechId: string; kind: LostKind }

let pending: readonly Loss[] = []
let serial = 0
/** What says a loss already marked can be restored, by the loss's id. */
const marked = new Map<number, () => void>()
const watchers = new Set<() => void>()

function setPending(next: typeof pending): void {
  pending = next
  for (const watch of watchers) watch()
}

/** A part of `mechId`'s is lost, and still to be chosen: the loss's id. */
export function noteLoss(mechId: string, kind: LostKind | null): number | null {
  if (kind === null) return null
  serial += 1
  setPending([...pending, { id: serial, mechId, kind }])
  return serial
}

/** A loss is answered: skipped, or marked, when `offerBack` offers to restore the part. */
export function settleLoss(loss: Loss, offerBack?: () => void): void {
  setPending(pending.filter(each => each.id !== loss.id))
  if (offerBack) marked.set(loss.id, offerBack)
}

/** A marked loss's part is restored, its roll standing: it is still to be chosen. */
export function askAgain(loss: Loss): void {
  marked.delete(loss.id)
  setPending([...pending, loss])
}

/** The roll behind a loss is replaced: it is asked for no more, or, once marked, offered back. */
export function withdrawLoss(id: number): void {
  setPending(pending.filter(each => each.id !== id))
  marked.get(id)?.()
  marked.delete(id)
}

/** None of this kind is left standing: every such loss is answered. */
export function settleAll(mechId: string, kind: LostKind): void {
  setPending(pending.filter(loss => loss.mechId !== mechId || loss.kind !== kind))
}

/** Forget every loss still to be chosen (tests). */
export function clearLosses(): void {
  setPending([])
  marked.clear()
}

/** The first loss a Mech still has to choose, or null, kept current. */
export function useLoss(mechId: string | null): Loss | null {
  const read = () => pending.find(loss => loss.mechId === mechId) ?? null
  return useSyncExternalStore(
    watch => {
      watchers.add(watch)
      return () => {
        watchers.delete(watch)
      }
    },
    read,
    read
  )
}

/** What an overload destroys, by its band. */
export function overloadLoss(effect: Pick<HeatCheckEffect, 'result'>): LostKind | null {
  const { outcome } = effect.result
  return outcome === 'system-destroyed'
    ? 'system'
    : outcome === 'module-destroyed'
      ? 'module'
      : null
}

/** The rows that destroy a part, by their label: Critical Damage's, and a Bio-Chassis's. */
const LOSS_ROWS: Record<string, LostKind> = {
  'System Destruction': 'system',
  'Module Destruction': 'module',
  'SYSTEM DESTRUCTION': 'system',
  'MODULE DESTRUCTION': 'module'
}

/** What a Critical Damage roll destroys (a Bio-Chassis's own table too), by its row's label. */
export function tableLoss(tableName: string, die: number | undefined): LostKind | null {
  const table = SalvageUnionReference.RollTables.getByName(tableName)?.table
  if (table === undefined || die === undefined) return null
  const { label } = resultForTable(table, die).result
  return label === undefined ? null : (LOSS_ROWS[label] ?? null)
}

/**
 * A part still there to lose: its own key (`copyKeys`), its name and whether it
 * is Damaged, with its Uses left where it counts them.
 */
export type StandingPart = {
  key: string
  name: string
  damaged: boolean
  uses?: { left: number; max: number }
}

/** A Mech's Systems or Modules not yet Destroyed; copies alike in condition and Uses are one choice. */
export function standingParts(mech: Mech, kind: LostKind): StandingPart[] {
  const slugs = kind === 'system' ? mech.systems : mech.modules
  const conditions = (kind === 'system' ? mech.systemConditions : mech.moduleConditions) ?? {}
  const keys = copyKeys(slugs)
  const parts = slugs.flatMap((slug, at) => {
    const key = keys[at] ?? slug
    if (conditions[key] === 'destroyed') return []
    const item = kind === 'system' ? resolveSystem(slug) : resolveModule(slug)
    const max = item ? itemEconomy(item).maxUses : 0
    const uses = { left: itemUsesRemaining(max, mech.itemUses?.[key]), max }
    return [
      {
        key,
        name: item?.name ?? slug,
        damaged: conditions[key] === 'damaged',
        ...(max > 0 ? { uses } : {})
      }
    ]
  })
  return parts.filter(
    (part, at) =>
      parts.findIndex(
        p => p.name === part.name && p.damaged === part.damaged && p.uses?.left === part.uses?.left
      ) === at
  )
}

/** The fields that set one part's condition. */
export function conditionPatch(
  mech: Mech,
  kind: LostKind,
  key: string,
  condition: 'intact' | 'damaged' | 'destroyed'
): Partial<Mech> {
  return kind === 'system'
    ? { systemConditions: { ...mech.systemConditions, [key]: condition } }
    : { moduleConditions: { ...mech.moduleConditions, [key]: condition } }
}
