/**
 * Deleting a unit of the Training Bay (r5 D9, r6 E3): no confirm, a notice
 * whose Undo brings back the same unit, under its own id with its body and
 * links (a Mech's Pilot and crawler, a Pilot's Mech), not a copy. Several
 * Mechs deleted at once (the shelf's Select) share one notice and one Undo.
 *
 * Only where the Undo truly restores (`undoesDelete`): a unit in a Game is
 * gone for everyone at the table, and an NPC an encounter fields leaves it,
 * so those still ask first, and their confirm says why.
 */

import type { EntityKind } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import type { SoftLink } from 'game-domain/schemas/softLink'
import { toast } from '../../components/index'
import { failedToast } from '../../lib/connection/failedToast'
import { mechCopy } from '../../messages/build-mech'
import type { EntityForType } from '../../replica/types'
import { useUnits } from '../../replica/units'
import { restoreToast } from './Pattern/buildConfirm.model'

/** A unit's name, as its notice says it: a Pilot by its label (`pilotLabel`). */
function nameOf(kind: EntityKind, record: { name?: string; callsign?: string }): string {
  return kind === 'pilot' ? pilotLabel(record as never) : (record.name ?? '')
}

/**
 * Whether deleting a `kind` is undone by its notice, not asked first: one on
 * the Training Bay, never in a Game (gone for the whole table), and an NPC
 * only while no encounter fields it (`fielded`) and no crawler crews it: it
 * leaves those, which the Undo could not put back as they were.
 */
export function undoesDelete(
  kind: EntityKind,
  unit: { id: string; gameId?: string | null },
  fielded = false
): boolean {
  if (typeof unit.gameId === 'string') return false
  if (kind !== 'npc') return true
  if (fielded) return false
  return !useUnits
    .getState()
    .list('softLink')
    .some(l => l.type === 'npc-to-crawler' && l.from.id === unit.id)
}

/** Send the unit back, then draw its links again; `quiet` leaves the notice to the caller. */
export async function putBack<T extends EntityKind>(
  kind: T,
  record: EntityForType<T>,
  links: SoftLink[],
  quiet = false
): Promise<boolean> {
  const units = useUnits.getState()
  const name = nameOf(kind, record as { name?: string; callsign?: string })
  try {
    await units.restore(kind, record)
    for (const { id: _id, createdAt: _at, ...link } of links) await units.create('softLink', link)
    if (!quiet) toast.success(mechCopy('mechPutBack', { name }))
    return true
  } catch (err) {
    failedToast(err, mechCopy('mechNotPutBack', { name }), () => {
      void putBack(kind, record, links, quiet)
    })
    return false
  }
}

/** Delete the Mech, and say so with the Undo. Throws as `delete` does. */
export async function deleteMech(id: string): Promise<void> {
  await deleteMechs([id])
}

/**
 * Delete one unit at once, and say so with the Undo, which puts back the
 * same unit and its links. Throws as `delete` does, with nothing said.
 */
export async function deleteUnitNow(kind: EntityKind, id: string): Promise<void> {
  const units = useUnits.getState()
  const record = units.get(kind, id)
  if (record === null) return
  const links = units.list('softLink').filter(l => l.from.id === id || l.to.id === id)
  await units.delete(kind, id)
  restoreToast(
    mechCopy('mechDeleted', { name: nameOf(kind, record as { name?: string; callsign?: string }) }),
    () => void putBack(kind, record, links)
  )
}

/**
 * Delete these Mechs, then one notice with one Undo for all of them. Throws on
 * the first that fails, after the notice for those already gone.
 */
export async function deleteMechs(ids: readonly string[]): Promise<void> {
  const units = useUnits.getState()
  const gone: { record: EntityForType<'mech'>; links: SoftLink[] }[] = []
  let failure: unknown
  for (const id of ids) {
    const record = units.get('mech', id)
    if (record === null) continue
    const links = units.list('softLink').filter(l => l.from.id === id || l.to.id === id)
    try {
      await units.delete('mech', id)
      gone.push({ record, links })
    } catch (err) {
      failure = err
      break
    }
  }
  const [only] = gone
  if (only !== undefined)
    restoreToast(
      gone.length === 1
        ? mechCopy('mechDeleted', { name: only.record.name })
        : mechCopy('mechsDeleted', { count: String(gone.length) }),
      () =>
        void (async () => {
          if (gone.length === 1) {
            await putBack('mech', only.record, only.links)
            return
          }
          let back = 0
          for (const { record, links } of gone)
            if (await putBack('mech', record, links, true)) back += 1
          if (back > 0) toast.success(mechCopy('mechsPutBack', { count: String(back) }))
        })()
    )
  if (failure !== undefined) throw failure
}
