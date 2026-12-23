/**
 * A Downtime step's Undo. The step writes whole fields, and a pilot's marks and
 * injuries, or a mech's parts, may change again before the Undo is pressed, so
 * it takes back only what the step did to them.
 */

import { sameCopies } from 'game-domain/itemCopies'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { Injury } from '../lib/rules/injuries'
import { withoutInjury } from '../lib/rules/injuries'
import { runWrite } from '../lib/runWrite'
import { loadoutTurn, pilotTurn, writeInTurn } from '../lib/writeInTurn'
import { PLAY_UNDO } from '../replica/provenance'
import type { PlayActions } from './usePlayActions'

/** Each field a patch writes, as the unit held it before: what its Undo writes back. */
function priorOf(unit: object, patch: object): Record<string, unknown> {
  const was = unit as Record<string, unknown>
  return Object.fromEntries(Object.keys(patch).map(field => [field, was[field]]))
}

/**
 * The step's patch to a pilot taken back off the pilot `now`: the marks it
 * cleared and the injuries it healed come back beside any made since.
 */
function pilotUndoPatch(before: Pilot, patch: Partial<Pilot>, now: Pilot): Record<string, unknown> {
  const back = priorOf(before, patch)
  if (patch.usedToggles !== undefined)
    // A mark pressed on and off again since says nothing about the one before it.
    back.usedToggles = {
      ...before.usedToggles,
      ...Object.fromEntries(Object.entries(now.usedToggles ?? {}).filter(([, used]) => used))
    }
  if (patch.injuries !== undefined) {
    const healed = patch.injuries.reduce<readonly Injury[]>(withoutInjury, before.injuries ?? [])
    back.injuries = [...healed, ...(now.injuries ?? [])]
  }
  return back
}

/** The pilot's half of a step's Undo, read off the store when it is pressed; null with nothing to undo. */
export function pilotTakeBack(before: Pilot, patch: Partial<Pilot>) {
  if (Object.keys(patch).length === 0) return null
  return {
    id: before.id,
    patch: (store: { get: (type: 'pilot', id: string) => Pilot | null }) =>
      pilotUndoPatch(before, patch, store.get('pilot', before.id) ?? before)
  }
}

/** What is kept of a mech's parts by each copy's key. */
const PART_MARKS = ['systemConditions', 'moduleConditions', 'itemUses'] as const

/**
 * The step's patch to a mech taken back off the mech `now`. Each mark the step
 * moved goes back on the copy it was on; one whose part has had a copy go on or
 * off since stays as it is, for its key names another copy by now, or none.
 */
function mechUndoPatch(before: Mech, patch: Partial<Mech>, now: Mech): Record<string, unknown> {
  const back = priorOf(before, patch)
  for (const field of PART_MARKS) {
    if (!(field in patch)) continue
    const was: Record<string, unknown> = before[field] ?? {}
    const made: Record<string, unknown> = patch[field] ?? {}
    const marks: Record<string, unknown> = { ...now[field] }
    for (const key of new Set([...Object.keys(was), ...Object.keys(made)])) {
      if (was[key] === made[key] || !sameCopies(now, before, key)) continue
      if (key in was) marks[key] = was[key]
      else delete marks[key]
    }
    back[field] = marks
  }
  // Only what the step took off goes back on, and only the SP it gave comes off.
  if (patch.conditions !== undefined) {
    const kept = now.conditions
    const off = before.conditions.filter(each => !patch.conditions?.includes(each))
    back.conditions = [...kept, ...off.filter(each => !kept.includes(each))]
  }
  const [had, made, has] = [before.currentSP, patch.currentSP, now.currentSP]
  if (had !== undefined && made !== undefined && has !== undefined) {
    back.currentSP = Math.max(0, has - (made - had))
  }
  return back
}

/** The mech's half of a step's Undo, read off the store when it is pressed; null with nothing to undo. */
export function mechTakeBack(before: Mech, patch: Partial<Mech>) {
  if (Object.keys(patch).length === 0) return null
  return {
    id: before.id,
    patch: (store: { get: (type: 'mech', id: string) => Mech | null }) =>
      mechUndoPatch(before, patch, store.get('mech', before.id) ?? before)
  }
}

/** Take the step back off both, each in its own turn, from what it then holds. */
export function takeStepBack(
  store: PlayActions['store'],
  onPilot: ReturnType<typeof pilotTakeBack>,
  onMech: ReturnType<typeof mechTakeBack>
): void {
  if (onPilot)
    runWrite(() =>
      writeInTurn(pilotTurn(onPilot.id), () =>
        store.update('pilot', onPilot.id, onPilot.patch(store), PLAY_UNDO)
      )
    )
  if (onMech)
    runWrite(() =>
      writeInTurn(loadoutTurn(onMech.id), () =>
        store.update('mech', onMech.id, onMech.patch(store), PLAY_UNDO)
      )
    )
}
