/**
 * Where a write leaves the client: every send to the server of record, each
 * awaited by the replica before it holds the change, so a write the server
 * refused did not happen here either (the replica). The sends are `ops`
 * batches and acts on the room's socket (`rooms/protocol.ts`).
 *
 * Offline, an op on the player's own pilot, mech or NPC waits
 * (`waitingEdits.ts`), and goes up to its room when the status is `live` again
 * (ADR-063 decision 9). Every other send off `live` is a no-op: the replica has
 * already refused the write. Online or not, an edit made on an older copy is
 * merged with the newer one and goes again; a value both changed is the
 * player's to settle (`asideEdits.ts`), and stays the room's until they do.
 */

import { PART_FIELDS } from 'game-domain/itemCopies'
import type { OpInput } from 'game-domain/ops/applyOp'
import { isEmptyOp } from 'game-domain/ops/applyOp'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { SoftLink } from 'game-domain/schemas/softLink'
import type { OpInput as KitOpInput } from 'kithtown/saving'
import { fieldsOf } from 'kithtown/saving'
import type { Answer, Kept } from 'kithtown/saving/browser'
import { myPerson } from '../lib/auth/session'
import { sharedCopy } from '../messages/components-shared'
import type { RoomUnit } from '../rooms/protocol'
import { loggedAs } from './madeHere'
import { gameGone } from './myGames'
import { holderOf, isAnothers, isOwn, row } from './replica'
import { roomCall } from './roomCalls'
import { noteRoomChange } from './roomChanges'
import type { Room } from './roomSocket'
import { onRoomOpen, RoomDeclined, roomReady } from './roomSocket'
import { mayQueue, subscribeSync, syncStatus, WritesBlockedOffline, writable } from './sync'
import type { Place, UnitKind } from './waitingEdits'
import { createWaitingEdits } from './waitingEdits'
import { roomToSend } from './waitingRoom'

/** What the room answered for a unit it made: its version and `headSeq`. */
export type Applied = { version: number; headSeq: number }

/**
 * Create or delete one entity in the room it lives in, and **fail if it does
 * not land**: its Game's room, or the player's account room for the Shelf.
 * A change to one is an op (`sendOp`).
 *
 * The room is the server of record, and the replica cannot legitimately be
 * ahead of it: a write the room refused **did not happen**, so the store
 * awaits this before touching its rows and lets the refusal throw.
 *
 * Returns immediately off `live`; the store has already refused any other
 * write (`requireWritable`).
 */
export async function sendRow(
  type: EntityRef['type'] | 'softLink',
  op:
    | { kind: 'upsert'; appId: string; gameId: string | null; body: unknown }
    | { kind: 'delete'; appId: string; gameId: string | null }
): Promise<Applied | undefined> {
  if (!writable()) return
  // Links are addressed by their endpoints rather than by an id, so they take
  // a different call shape — see `sendLink`.
  if (type === 'softLink') return
  const room = await roomFor(op.gameId)
  if (op.kind === 'delete') {
    await room.act('removeUnit', { unitId: op.appId })
    return
  }
  await room.act('createUnit', { id: op.appId, kind: type, body: op.body })
  // A room makes a unit at seq 0, so the next op can be made against it
  // before the snapshot arrives.
  return { version: 0, headSeq: 0 }
}

/**
 * The open room a unit in `gameId` is written through, once its socket is
 * open (`roomReady`); none open or coming, the write fails as offline.
 */
export async function roomFor(gameId: string | null): Promise<Room> {
  const room = await roomReady(gameId)
  if (room === null) throw new WritesBlockedOffline()
  return room
}

/**
 * Send one op to its unit's room (ADR-063), and **fail if it does not land**;
 * the replica awaits this before it holds the change, and the unit's new
 * headSeq comes back as the room's `applied`. An op that moves its unit hands
 * it to the new room first (`entities.move`). Answers whether it landed, or
 * waits in the outbox.
 */
export async function sendOp(
  unit: UnitKind,
  gameId: string | null,
  op: OpInput,
  move?: string | null
): Promise<'landed' | 'waits'> {
  const place = { unit, gameId }
  // As it was made: the room may bring another screen's change before it goes.
  const was = heldBefore(unit, op)
  if (!writable()) {
    // The room takes only its player's own from the outbox: not another's, nor one that is nobody's.
    const nobodys = holderOf(unit, op.unitId) === null
    if (unit !== 'crawler' && (nobodys || isAnothers(unit, op.unitId, myPerson())))
      throw new WritesBlockedOffline()
    if (queues(unit, op.patch) && !isEmptyOp(op)) await keepWaiting(place, op, was)
    return 'waits'
  }
  // A move is a handoff between rooms (`entities.move`), then the rest of the
  // op in its new one.
  if (move !== undefined) {
    await roomCall('entities.move', { kind: unit, appId: op.unitId, gameId: move })
    noteRoomChange()
  }
  if (isEmptyOp(op)) return 'landed'
  const room = await roomReady(move === undefined ? gameId : move)
  const own = unit !== 'crawler' && isOwn(unit, op.unitId, myPerson())
  const mayWait = () => move === undefined && own && queues(unit, op.patch)
  if (room === null) {
    // The room never opened, and the tab has since learned it is offline.
    if (mayWait()) {
      await keepWaiting(place, op, was)
      return 'waits'
    }
    throw new WritesBlockedOffline()
  }
  await loaded()
  const now = move === undefined ? place : { unit, gameId: move }
  if (queue.waiting(op.unitId).length > 0) return sendBehind(now, op, was, own)
  try {
    await sentOnline(room, [op])
    queue.overtake(op, was)
    return 'landed'
  } catch (err) {
    if (err instanceof RoomDeclined && err.unit !== undefined) return sendBehind(now, op, was, own)
    // Sent down a line that died, the player's own edit waits in the outbox as
    // one made offline does. It may have landed, and it goes again under its
    // own id, which a room applies once.
    if (!(err instanceof WritesBlockedOffline) || !mayWait()) throw err
    await keepWaiting(place, op, was, true)
    return 'waits'
  }
}

/** Send `ops` to `room` for its answer, or take them back once the tab learns it is offline. */
async function sentOnline(room: Room, ops: readonly OpInput[]): Promise<void> {
  // Offline before it goes, it does not: sent, it could land with its author told it may not have.
  if (syncStatus() === 'offline') throw new WritesBlockedOffline()
  await unlessOffline(room.submit(ops), () => room.withdraw?.(ops[0]?.id ?? ''))
}

/**
 * `answer`, or `unanswered` once the tab learns it is offline, so nothing waits
 * behind it (`units.inTurn`). `withdraw` then takes back what was sent: a change
 * its author was told did not go must not land by itself.
 */
async function unlessOffline<T>(answer: Promise<T>, withdraw?: () => void): Promise<T> {
  let stop: () => void = () => undefined
  const offline = new Promise<never>((_, reject) => {
    const heard = () => {
      if (syncStatus() !== 'offline') return
      withdraw?.()
      reject(new WritesBlockedOffline('unanswered'))
    }
    stop = subscribeSync(heard)
  })
  try {
    return await Promise.race([answer, offline])
  } finally {
    stop()
  }
}

// ── The outbox: the edits that wait (`waitingEdits.ts`) ───────────────────

/**
 * Whether an edit to `unit` waits in the outbox now rather than being
 * refused: offline, on the player's own pilot, mech or NPC, and not a move (a
 * container is Game-wide, as a crawler is).
 */
export function queues(unit: EntityRef['type'] | 'softLink', patch: object): boolean {
  return mayQueue() && unit !== 'crawler' && unit !== 'softLink' && !('gameId' in patch)
}

/** What the op's fields hold here before it does, an absent one undefined. */
function heldBefore(unit: UnitKind, op: OpInput): Record<string, unknown> {
  const held = (row(unit, op.unitId) ?? {}) as Record<string, unknown>
  // A Mech's loadout too: what is kept of one of its parts names it by its place there.
  const loadout = unit === 'mech' ? PART_FIELDS : []
  const fields = [...fieldsOf(op), ...loadout]
  return Object.fromEntries(fields.map(field => [field, held[field]]))
}

/** The units with an edit made online in the queue (`sendBehind`), and what their rooms took since. */
const online = new Map<string, { own: boolean; landed: Set<string> }>()

/** One waiting edit to its room, once the device has it: it may land from here on. */
async function send(op: KitOpInput): Promise<Answer> {
  const { unit, gameId } = placeOf(op.unitId)
  if (gameGone(gameId)) return { is: 'declined', why: sharedCopy('offlineGameGone') }
  await keptOnDevice()
  const room = roomToSend(unit, op.unitId, gameId)
  if (room === null || !writable()) throw new WritesBlockedOffline()
  let kept: Kept | undefined
  try {
    const sent = room.submit([op as OpInput], {
      // Somebody else's sheet, or a crawler, is written only online.
      replayed: online.get(op.unitId)?.own !== false,
      landed: said => {
        kept = keptOf(said)
      }
    })
    // Whoever made it online is told at once (`sendBehind`); nobody waits on the rest.
    await (online.has(op.unitId) ? unlessOffline(sent, () => room.withdraw?.(op.id)) : sent)
    online.get(op.unitId)?.landed.add(op.id)
    return { is: 'applied', unit: kept }
  } catch (err) {
    if (!(err instanceof RoomDeclined)) throw err
    return err.unit === undefined
      ? { is: 'declined', why: err.message }
      : { is: 'conflict', unit: keptOf(err.unit) }
  }
}

const keptOf = ({ appId, headSeq, body, updatedAt }: RoomUnit): Kept => ({
  id: appId,
  seq: headSeq,
  body,
  at: updatedAt
})

const edits = createWaitingEdits(send, unitId => online.get(unitId)?.own === false)
const { queue, loaded, refreshed, keptOnDevice, placeOf, notePlace, askedAbout } = edits
export const { refusedEdits, openQuestions, onSetAside } = edits

/** Every edit set aside for the player: refused, or asked about. */
export const editsAside = () => [...refusedEdits(), ...openQuestions()]

type Before = Record<string, unknown>

/** Keep one edit until it can go; `sent`, it went and was never answered. */
async function keepWaiting(place: Place, op: OpInput, was: Before, sent = false): Promise<void> {
  await refreshed()
  notePlace(op.unitId, place)
  queue.add(op, was, sent)
  await keptOnDevice()
}

/** The edit met a change made somewhere else, and what of it was left is the player's to settle. */
export class SetAside extends RoomDeclined {}

/**
 * An edit made online that goes through the queue: one waits before it, or
 * another screen's change landed first and the two are merged. Answers as
 * `sendOp`; throws `SetAside` where nothing of it landed.
 */
async function sendBehind(
  place: Place,
  op: OpInput,
  was: Before,
  own: boolean
): Promise<'landed' | 'waits'> {
  const { unitId } = op
  const before = new Set(queue.aside(unitId).map(w => w.op.id))
  const landed = new Set<string>()
  online.set(unitId, { own, landed })
  askedAbout.delete(unitId)
  try {
    notePlace(unitId, place)
    queue.add(op, was)
    await unlessOffline(queue.flush(unitId))
  } catch (err) {
    if (own) return 'waits'
    for (const { op: left } of queue.waiting(unitId)) queue.drop(left.id)
    throw err
  } finally {
    online.delete(unitId)
  }
  if (landed.has(loggedAs(op.id))) return 'landed'
  const refused = queue.aside(unitId).find(w => !before.has(w.op.id) && w.aside && 'why' in w.aside)
  if (refused?.aside && 'why' in refused.aside) {
    if (own) throw new SetAside(refused.aside.why)
    queue.drop(refused.op.id)
    throw new RoomDeclined(refused.aside.why)
  }
  if (askedAbout.has(unitId)) throw new SetAside(sharedCopy('changedTwice'))
  // The room had all of it already.
  return 'landed'
}

/** The units with an op still to be sent, each once: what signing out would lose (`keptHere.model.ts`). */
export async function waitingUnits(): Promise<{ unit: UnitKind; id: string }[]> {
  await refreshed()
  const ids = new Set(queue.waiting().map(({ op }) => op.unitId))
  return [...ids].map(id => ({ unit: placeOf(id).unit, id }))
}

const flushWatchers = new Set<() => void>()

/** Hear each time a flush that had something to send is over, whatever became of it. */
export function onOutboxFlushed(watch: () => void): () => void {
  flushWatchers.add(watch)
  return () => flushWatchers.delete(watch)
}

/**
 * Whether nothing of a unit's is left to go up, so its room has every edit:
 * at once where none waits, else once a flush under way is over.
 */
export async function allSent(id: string): Promise<boolean> {
  const sent = async () => !(await waitingUnits()).some(waits => waits.id === id)
  if (await sent()) return true
  await flushing
  return sent()
}

/** Whether an edit set aside still waits for its answer: another tab may have given it. */
export async function stillAside(opId: string): Promise<boolean> {
  await refreshed()
  return queue.aside().some(w => w.op.id === opId)
}

/** The player answered an edit set aside: it goes from this device. */
export async function dropAside(opId: string): Promise<void> {
  await loaded()
  queue.drop(opId)
  await keptOnDevice()
}

let flushing: Promise<string[]> | null = null

/**
 * Send what waits, a unit at a time, its edits in the order they were made, as
 * replayed (the room takes them only on the player's own units); answers why
 * each edit not taken was refused. One made on an older copy is merged with
 * the newer one and goes again; one the room will not take, or of a Game the
 * player is no longer in (`gameGone`), is set aside for them, and what follows
 * it carries on. A unit whose room is not open yet waits without holding up
 * the others; once the connection has gone again the rest waits for next time.
 * A call while one is under way waits for it and answers none, so each refusal
 * is told once.
 */
export function flushOutbox(): Promise<string[]> {
  if (flushing !== null) return flushing.then(() => [])
  flushing = (async () => {
    let tried = false
    const refused = () => refusedEdits().map(({ op }) => op.id)
    try {
      await refreshed()
      const before = new Set(refused())
      // A unit's edits go in the order they were made: past one still waiting, none does.
      const passed = new Set<string>()
      for (;;) {
        const next = queue.waiting().find(({ op }) => !passed.has(op.unitId))
        if (next === undefined || !writable()) break
        const { unitId } = next.op
        const { unit, gameId } = placeOf(unitId)
        if (!gameGone(gameId) && roomToSend(unit, unitId, gameId) === null) {
          passed.add(unitId)
          continue
        }
        tried = true
        try {
          await queue.flush(unitId)
        } catch {
          // Not answered: what is left waits for the next time a room opens.
          passed.add(unitId)
        }
      }
      return refusedEdits().flatMap(({ op, refused }) => (before.has(op.id) ? [] : [refused]))
    } finally {
      flushing = null
      if (tried) for (const watch of flushWatchers) watch()
    }
  })()
  return flushing
}

/**
 * Send all that waits, going again as each room opens: a page is `live`
 * before its sockets are. Resolves once nothing waits to be sent, or off
 * `live`. The caller keeps the time (`signOutHere`).
 */
export async function sendAllWaiting(): Promise<void> {
  for (;;) {
    let opened: (() => void) | undefined
    const nextOpen = new Promise<void>(resolve => {
      opened = resolve
    })
    const stop = onRoomOpen(() => opened?.())
    try {
      await flushOutbox()
      if (!writable() || queue.waiting().length === 0) return
      await nextOpen
    } finally {
      stop()
    }
  }
}

/** The session ended: what waited is nobody's now (the device's copy goes with the rows). */
export function forgetOutbox(): void {
  flushing = null
  online.clear()
  edits.forget()
}

/**
 * Write one soft link, and fail if it does not land.
 *
 * Addressed by its endpoints because a room keys a link by its type, ends and
 * slot, and needs no id — `from.id`/`to.id` already are app ids. That also makes it
 * naturally idempotent, so a repeated write is a no-op rather than a duplicate
 * wire.
 */
export async function sendLink(kind: 'upsert' | 'delete', link: SoftLink | null): Promise<void> {
  if (!writable()) return
  if (link === null) return
  // A link without both endpoints has nothing to address, and half a link
  // fails validation server-side for no benefit.
  if (link.from?.id === undefined || link.to?.id === undefined) return

  const args = {
    from: link.from,
    to: link.to,
    type: link.type,
    ...(link.slot === undefined ? {} : { slot: link.slot })
  }
  // The room holding its from end wires it (a link never crosses
  // containers); a unit with no copy here is on the Shelf.
  const room = await roomFor(gameOfUnit(link.from))
  await room.act(kind === 'upsert' ? 'drawLink' : 'removeLink', { link: args })
}

/** The Game a unit is in, as the replica holds it; null on the Shelf, or not held here. */
function gameOfUnit(ref: { type: EntityRef['type']; id: string }): string | null {
  const held = row(ref.type, ref.id) as { gameId?: string | null } | null
  return held?.gameId ?? null
}

/** One op a transfer applies; a crawler's may move it first (`move`, its container). */
export type TransferWrite = {
  unit: UnitKind
  gameId: string | null
  op: OpInput
  move?: string | null
}

/**
 * Commit a cross-entity transfer (`units.transfer`) as ONE batch to the room
 * its units share, and fail if it does not land: the room holds either every
 * op of a stow, a load or a scrap hand-off, or none of them. A room cannot
 * hold half of one, so a transfer between units in two rooms, or one that
 * moves a unit, is refused before anything is sent. One whose line dies is
 * told as unanswered, never resent: its room closes with the tab offline, and
 * once back the sheets show whether it landed, before anyone does it again.
 */
export async function sendTransfer(writes: readonly TransferWrite[]): Promise<void> {
  if (!writable()) return
  const gameId = writes[0]?.gameId ?? null
  if (!writes.every(w => w.gameId === gameId && w.move === undefined)) {
    throw new RoomDeclined('Both sides of a transfer must be at the same table')
  }
  const room = await roomFor(gameId)
  const sent = writes
    .filter(({ op }) => !isEmptyOp(op))
    .map(({ unit, op }) => ({ op, was: heldBefore(unit, op) }))
  await loaded()
  await sentOnline(
    room,
    sent.map(({ op }) => op)
  )
  // A question about a value it moved is answered by it.
  for (const { op, was } of sent) queue.overtake(op, was)
}
