import { asGmEdit } from '../ops'
import type { GameStore } from './store'
import { unitName } from './units'

/** A pilot or mech its Mediator edited, and when they last did. */
export type GmEdited = { id: string; kind: 'pilot' | 'mech'; name: string | null; at: number }

const LATELY_MS = 30 * 24 * 60 * 60_000

/**
 * Each pilot and mech of `person`'s here that somebody else edited as its
 * Mediator in the last 30 days, for the count in their header
 * (`worker/waiting.ts`). One with nothing of the player's to read is none, as
 * on the sheet's own line (`GmNews`).
 */
export function gmEditedLately(store: GameStore, person: string, now: number): GmEdited[] {
  const rows = store.sql.exec(
    `select o.unit_id as id, max(o.at) as at from ops o join units u on u.id = o.unit_id
     where u.owner_id = ? and o.author <> u.owner_id and o.state = 'applied' and o.at > ?
       and substr(o.source, 1, ?) = ?
       and (o.unset is not null
         or exists (select 1 from json_each(o.patch) where key <> 'updatedAt'))
     group by o.unit_id`,
    person,
    now - LATELY_MS,
    asGmEdit('').length,
    asGmEdit('')
  )
  return rows.flatMap(({ id, at }): GmEdited[] => {
    const unit = store.unit(String(id))
    if (unit === null || (unit.kind !== 'pilot' && unit.kind !== 'mech')) return []
    return [{ id: unit.id, kind: unit.kind, name: unitName(unit), at: Number(at) }]
  })
}
