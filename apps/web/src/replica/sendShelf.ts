/**
 * The Shelf's records (saved patterns, the NPC tray, encounters), each
 * committed through the player's account room.
 */

import { roomFor } from './outbox'
import { writable } from './sync'

/**
 * A Shelf record's write, through the account room (`shelf.upsert<Record>` /
 * `shelf.remove<Record>`); refused while its socket is not open.
 */
async function shelfAct(
  op: { kind: 'upsert'; record: { id: string } } | { kind: 'delete'; id: string },
  record: 'MechPattern' | 'EncounterNpc' | 'Encounter',
  idArg: string
): Promise<void> {
  const room = await roomFor(null)
  await (op.kind === 'delete'
    ? room.act(`shelf.remove${record}`, { [idArg]: op.id })
    : room.act(`shelf.upsert${record}`, { body: op.record }))
}

/**
 * Commit one saved-pattern write.
 *
 * Addressed by the id inside the body rather than by an `appId` column, because
 * `mechPatterns` has none and needs none — a pattern's own id already is its app
 * id, which makes the upsert idempotent.
 *
 * Same early return as every other commit here: off the server of record this
 * is a no-op rather than an error.
 */
export async function sendPattern(
  op: { kind: 'upsert'; record: { id: string } } | { kind: 'delete'; id: string }
): Promise<void> {
  if (!writable()) return
  await shelfAct(op, 'MechPattern', 'patternId')
}

/**
 * Commit one shelf-NPC write.
 *
 * Shelf only. A tray inside a Game belongs to the table rather than to a member
 * and is reached through `mediator.*` by the Mediator's role; this store holds
 * the personal tray.
 */
export async function sendTrayNpc(
  op: { kind: 'upsert'; record: { id: string } } | { kind: 'delete'; id: string }
): Promise<void> {
  if (!writable()) return
  await shelfAct(op, 'EncounterNpc', 'npcId')
}

/**
 * Commit one encounter write (ADR-059). Shelf only and always the owner's,
 * like a pattern; a Game runs a copy through `mediator.runEncounter`.
 */
export async function sendEncounter(
  op: { kind: 'upsert'; record: { id: string } } | { kind: 'delete'; id: string }
): Promise<void> {
  if (!writable()) return
  await shelfAct(op, 'Encounter', 'encounterId')
}
