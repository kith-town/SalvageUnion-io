import { hasCondition, storedMechConditions } from 'game-domain/mechConditions'
import type { RangeBand, SeatMount, SeatResolving } from 'game-domain/schemas/seat'
import type { GameStore } from './game/store'
import { bit, fromJson, fromJsonOrNull } from './game/store'

/** A stored mech body carries the "Destroyed" condition (or a body saved before, its flag). */
export function isDestroyedMech(body: Record<string, unknown>): boolean {
  return hasCondition(storedMechConditions(body), 'Destroyed')
}

/**
 * Each pilot's seat (ADR-038 §2), as Play left it: which mech they are aboard
 * is still read (`game/eventLines.ts`), and a seat still travels with its
 * pilot between rooms. No act changes one now.
 */

export type SeatRead = {
  pilotId: string
  mount: SeatMount
  range: RangeBand
  activeEffects: string[]
  resolving: SeatResolving | null
  ejected: boolean
  /** Null for a pilot that has not sat down yet. */
  updatedAt: number | null
}

/** Write a pilot's seat, replacing the one it had. */
export function putSeat(store: GameStore, seat: SeatRead & { updatedAt: number }): void {
  store.rows(
    `insert into seats (pilot_id, mount, range_band, active_effects, resolving, ejected, updated_at)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict(pilot_id) do update set mount = excluded.mount, range_band = excluded.range_band,
       active_effects = excluded.active_effects, resolving = excluded.resolving,
       ejected = excluded.ejected, updated_at = excluded.updated_at`,
    seat.pilotId,
    JSON.stringify(seat.mount),
    seat.range,
    JSON.stringify(seat.activeEffects),
    seat.resolving === null ? null : JSON.stringify(seat.resolving),
    bit(seat.ejected),
    seat.updatedAt
  )
}

/** A `seats` row, read. */
export function seatOf(row: Record<string, unknown>): SeatRead {
  return {
    pilotId: String(row.pilot_id),
    mount: fromJson<SeatMount>(row.mount as string),
    range: row.range_band as RangeBand,
    activeEffects: fromJson<string[]>(row.active_effects as string),
    resolving: fromJsonOrNull<SeatResolving>(row.resolving as string | null),
    ejected: row.ejected === 1,
    updatedAt: Number(row.updated_at)
  }
}
