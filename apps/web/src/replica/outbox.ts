/**
 * Where a write leaves the client: every send to the server of record, each
 * awaited by the replica before it holds the change, so a write the server
 * refused did not happen here either (the replica). The sends are `ops`
 * batches and acts on the room's socket (`rooms/protocol.ts`).
 *
 * Offline, an op on the player's own pilot, mech or NPC waits here, kept on
 * the device beside the rows (`persist.ts`), and goes up to its room when the
 * status is `live` again (ADR-063 decision 9). One the room does not take
 * stays, with why, until the player answers it (`refusedEdits.ts`). Every
 * other send off `live` is a no-op: the replica has already refused the write.
 */

import type { OpInput } from 'game-domain/ops/applyOp'
import { isEmptyOp } from 'game-domain/ops/applyOp'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { SoftLink } from 'game-domain/schemas/softLink'
import { myPerson } from '../lib/auth/session'
import { sharedCopy } from '../messages/components-shared'
import { noteFold } from './madeHere'
import { gameGone } from './myGames'
import { foldOps } from './outboxFold'
import { keepOutbox as keepOnDevice, readOutbox } from './persist'
import { SHEET_AUTO } from './provenance'
import { fieldSeqOf, headSeqOf, isOwn, row } from './replica'
import { roomCall } from './roomCalls'
import { noteRoomChange } from './roomChanges'
import type { Room } from './roomSocket'
import { onRoomOpen, RoomDeclined, roomReady } from './roomSocket'
import { mayQueue, subscribeSync, syncStatus, WritesBlockedOffline, writable } from './sync'
import { holdOutboxUnkept } from './unsaved'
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

/** A unit kind: what an op changes. */
type UnitKind = EntityRef['type']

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
  if (!writable()) {
    if (queues(unit, op.patch) && !isEmptyOp(op))
      await queue({ unit, gameId, op, was: heldBefore(unit, op) })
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
  const mayWait = () =>
    move === undefined && queues(unit, op.patch) && isOwn(unit, op.unitId, myPerson())
  const was = heldBefore(unit, op)
  if (room === null) {
    // The room never opened, and the tab has since learned it is offline.
    if (mayWait()) {
      await queue({ unit, gameId, op, was })
      return 'waits'
    }
    throw new WritesBlockedOffline()
  }
  try {
    await sentOnline(room, [op])
    return 'landed'
  } catch (err) {
    // Sent down a line that died, the player's own edit waits in the outbox as
    // one made offline does. It may have landed, and it goes again under its
    // own id, which a room applies once.
    if (!(err instanceof WritesBlockedOffline) || !mayWait()) throw err
    await queue({ unit, gameId, op, was, sent: true })
    return 'waits'
  }
}

/**
 * Send `ops` to `room` for its answer; `unanswered` once the tab learns it is
 * offline, so nothing waits behind it (`units.inTurn`). The batch is then
 * withdrawn: a change its author was told did not go must not land by itself.
 */
async function sentOnline(room: Room, ops: readonly OpInput[]): Promise<readonly string[]> {
  // Offline before it goes, it does not: sent, it could land with its author told it may not have.
  if (syncStatus() === 'offline') throw new WritesBlockedOffline()
  const answer = room.submit(ops)
  let stop: () => void = () => undefined
  const offline = new Promise<never>((_, reject) => {
    const heard = () => {
      if (syncStatus() !== 'offline') return
      room.withdraw?.(ops[0]?.id ?? '')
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

// ── The outbox: own units' ops made offline ──────────────────────────────

/** An op waiting to go, with where its author held the unit. */
type Waiting = {
  unit: UnitKind
  gameId: string | null
  op: OpInput
  /** What its fields held before it: what it moved, should it be refused (`refusedPatch`). */
  was?: Record<string, unknown>
  /** When it joined the outbox: the order they go up in. */
  made: number
  /** A flush has sent it. */
  sent?: true
  /** Why the room did not take it: it waits on the player now, not the room. */
  refused?: string
}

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
  // A Mech's loadout too: a mark on one of its parts names a copy by its place there.
  const loadout = unit === 'mech' ? ['systems', 'modules'] : []
  const fields = [...Object.keys(op.patch), ...(op.unset ?? []), ...loadout]
  return Object.fromEntries(fields.map(field => [field, held[field]]))
}

let waiting: Promise<Waiting[]> | null = null
/** `waiting`, once read; null once the session ended, so a flush still running keeps and tells nothing. */
let held: Waiting[] | null = null

/** The ops the device holds no copy of (or not yet), and those dropped here, which a slower read must not bring back. */
const unkept = new Set<string>()
const dropped = new Set<string>()

/** Keep `put` on the device and drop `drops` there; what it could not keep is unsaved until it is gone. */
async function keep(
  ops: readonly Waiting[],
  put: Waiting | null,
  drops: readonly string[] = []
): Promise<void> {
  if (ops !== held) return
  for (const id of drops) dropped.add(id)
  const puts = put === null ? [] : [{ id: put.op.id, made: put.made, write: put }]
  if (put !== null) unkept.add(put.op.id)
  const kept = await keepOnDevice(puts, drops)
  if (ops !== held) return
  if (put !== null && kept) unkept.delete(put.op.id)
  for (const id of drops) unkept.delete(id)
  holdOutboxUnkept(unkept.size > 0)
}

/** The outbox's ops, oldest first, read from the device on first use. */
function waitingOps(): Promise<Waiting[]> {
  if (waiting !== null) return waiting
  const read: Promise<Waiting[]> = readOutbox<Waiting>().then(kept => {
    const ops = kept ?? []
    if (waiting !== read) return ops
    held = ops
    noteRefused(ops)
    return ops
  })
  waiting = read
  return read
}

/**
 * `waitingOps`, as other tabs have left the device since: theirs join (one
 * closed offline sends nothing itself), one they sent, folded or answered
 * goes, and one they were refused is refused here. An op the device never
 * held stays.
 */
async function everyWaitingOp(): Promise<Waiting[]> {
  const ops = await waitingOps()
  // Judged by a read made after they were kept.
  const wasKept = new Set(ops.map(w => w.op.id).filter(id => !unkept.has(id)))
  const device = await readOutbox<Waiting>()
  if (device === null) return ops
  const there = new Map(device.map(w => [w.op.id, w]))
  for (const write of [...ops]) {
    const kept = there.get(write.op.id)
    if (kept === undefined) {
      if (wasKept.has(write.op.id)) ops.splice(ops.indexOf(write), 1)
      continue
    }
    if (kept.sent) write.sent = true
    // Moved on by the tab that landed the edit before it (`follow`).
    if ((kept.op.baseSeq ?? -1) > (write.op.baseSeq ?? -1)) write.op = kept.op
    if (kept.refused !== undefined) write.refused = kept.refused
  }
  for (const kept of device) {
    if (!dropped.has(kept.op.id) && !ops.some(w => w.op.id === kept.op.id)) ops.push(kept)
  }
  ops.sort((a, b) => a.made - b.made)
  noteRefused(ops)
  return ops
}

/** Take one op out of the outbox, here and on the device. */
async function drop(ops: Waiting[], id: string): Promise<void> {
  const at = ops.findIndex(w => w.op.id === id)
  if (at !== -1) ops.splice(at, 1)
  noteRefused(ops)
  await keep(ops, null, [id])
}

/**
 * Keep one op until the connection returns. A unit holds at most one unsent:
 * a later op folds into it, keeping its `baseSeq`, so a second edit offline
 * is not refused on reconnect for a field the first one changed. One already
 * sent may have landed under its id, which the room would not apply twice,
 * so a later edit waits behind it as an op of its own. The fold goes by the
 * later op's id for the same reason: another tab may hold the first and send it.
 */
async function queue(write: Omit<Waiting, 'made'>): Promise<void> {
  const ops = await everyWaitingOp()
  // Only into the unit's last: what follows a sent one is made on top of it.
  const last = ops.findLast(
    w => w.refused === undefined && w.unit === write.unit && w.op.unitId === write.op.unitId
  )
  // Nor the player's edit and the app's own (`SHEET_AUTO`) into one: only the first is theirs to undo.
  const mixed = (last?.op.source === SHEET_AUTO.source) !== (write.op.source === SHEET_AUTO.source)
  const same = write.sent === true || last?.sent === true || mixed ? undefined : last
  if (same === undefined) {
    const mine = { ...write, made: Math.max(Date.now(), (ops.at(-1)?.made ?? 0) + 1) }
    ops.push(mine)
    await keep(ops, mine)
    return
  }
  const was = same.op.id
  same.op = foldOps(same.op, write.op)
  noteFold(was, write.op.id)
  // Where the unit is now: a hidden Game sent it home since.
  same.gameId = write.gameId
  // One kept by an older version has none, and keeps none: half would mislead.
  if (same.was !== undefined) same.was = { ...write.was, ...same.was }
  await keep(ops, same, [was])
}

/**
 * `first` landed: an edit the player made on top of it (`later`, same unit)
 * is made against the unit as it now stands, or the room would refuse it for
 * a field the player's own first edit moved. Only when nobody else has
 * written a field it changes since: that is still theirs to be told. Answers
 * whether it changed `later`.
 */
function follow(first: OpInput, later: Waiting): boolean {
  const { op, unit } = later
  if (op.unitId !== first.unitId || op.baseSeq === null) return false
  const base = op.baseSeq
  const head = headSeqOf(unit, op.unitId)
  const body = row(unit, op.unitId) as Record<string, unknown> | null
  if (head === undefined || body === null) return false
  const mine = first.patch
  const gone = first.unset ?? []
  const clear = [...Object.keys(op.patch), ...(op.unset ?? [])].every(field => {
    if (field === 'updatedAt') return true
    if (field in mine) return JSON.stringify(body[field]) === JSON.stringify(mine[field])
    if (gone.includes(field)) return body[field] === undefined
    return (fieldSeqOf(unit, op.unitId, field) ?? Number.POSITIVE_INFINITY) <= base
  })
  if (clear) later.op = { ...op, baseSeq: head }
  return clear
}

/** The units with an op still to be sent, each once: what signing out would lose (`keptHere.model.ts`). */
export async function waitingUnits(): Promise<{ unit: UnitKind; id: string }[]> {
  const units = new Map<string, { unit: UnitKind; id: string }>()
  for (const { unit, op, refused } of await everyWaitingOp()) {
    if (refused === undefined) units.set(op.unitId, { unit, id: op.unitId })
  }
  return [...units.values()]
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

/** An edit made offline that the room did not take, kept until the player answers it. */
export type RefusedEdit = {
  unit: UnitKind
  op: OpInput
  was?: Record<string, unknown>
  refused: string
}

let refusedNow: readonly RefusedEdit[] = []
const refusedHeard = new Set<() => void>()

/** Publish which ops were refused, when that changed. */
function noteRefused(ops: readonly Waiting[]): void {
  if (ops !== held) return
  const now = ops.filter((w): w is Waiting & RefusedEdit => w.refused !== undefined)
  if (now.length === refusedNow.length && now.every((w, i) => w === refusedNow[i])) return
  refusedNow = now
  for (const heard of refusedHeard) heard()
}

/** The refused edits as they stand, oldest first. */
export const refusedEdits = (): readonly RefusedEdit[] => refusedNow

/** Hear the refused edits change; answers the unsubscribe. */
export function onRefusedEdits(listener: () => void): () => void {
  refusedHeard.add(listener)
  return () => refusedHeard.delete(listener)
}

/** Whether a refused edit still waits for its answer: another tab may have given it. */
export async function stillRefused(opId: string): Promise<boolean> {
  return (await everyWaitingOp()).some(w => w.op.id === opId)
}

/** The player answered a refused edit: it goes from this device. */
export async function dropRefusedEdit(opId: string): Promise<void> {
  await drop(await waitingOps(), opId)
}

let flushing: Promise<string[]> | null = null

/**
 * Send what waits, oldest first, one op at a time to its room, as replayed
 * (the room takes it only on the player's own units); answers why each op not
 * taken was refused. Whatever the reason (a clash, a room's own fault, a
 * Game the player is no longer in: `gameGone`), a refused op stays on the
 * device for the player to answer (`refusedEdits`), and is not sent again.
 * One whose room is only not open yet keeps waiting without
 * holding up the others; a send that fails outright (the connection went
 * again) stops, keeping the rest for next time. A call while one is under
 * way waits for it and answers none, so each refusal is told once.
 */
export function flushOutbox(): Promise<string[]> {
  if (flushing !== null) return flushing.then(() => [])
  flushing = (async () => {
    const declined: string[] = []
    const tried = new Set<Waiting>()
    try {
      const ops = await everyWaitingOp()
      const refuse = async (write: Waiting, reason: string) => {
        declined.push(reason)
        write.refused = reason
        noteRefused(ops)
        await keep(ops, write)
      }
      const passed = new Set<string>()
      // Found afresh each time: an edit may be queued while another is out, and
      // one refused, or answered in another tab, is no longer to be sent.
      for (;;) {
        const write = ops.find(w => w.refused === undefined && !tried.has(w))
        if (write === undefined || !writable()) break
        tried.add(write)
        if (gameGone(write.gameId)) {
          await refuse(write, sharedCopy('offlineGameGone'))
          continue
        }
        // A unit's edits go in the order they were made: past one still waiting, none does.
        const room = passed.has(write.op.unitId)
          ? null
          : roomToSend(write.unit, write.op.unitId, write.gameId)
        if (room === null) {
          passed.add(write.op.unitId)
          continue
        }
        // From here it may land, so nothing folds into it (`queue`).
        write.sent = true
        await keep(ops, write)
        try {
          await room.submit([write.op], { replayed: true })
        } catch (err) {
          if (!(err instanceof RoomDeclined)) throw err
          await refuse(write, err.message)
          continue
        }
        await drop(ops, write.op.id)
        for (const later of ops) {
          if (later.refused === undefined && follow(write.op, later)) await keep(ops, later)
        }
      }
    } catch {
      // Gone again: what is left waits for the next reconnect.
    } finally {
      flushing = null
      if (tried.size > 0) for (const watch of flushWatchers) watch()
    }
    return declined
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
      if (!writable() || (await waitingOps()).every(w => w.refused !== undefined)) return
      await nextOpen
    } finally {
      stop()
    }
  }
}

/** The session ended: what waited is nobody's now (the device's copy goes with the rows). */
export function forgetOutbox(): void {
  waiting = null
  flushing = null
  held = []
  noteRefused(held)
  held = null
  unkept.clear()
  dropped.clear()
  holdOutboxUnkept(false)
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
  const ops = writes.map(w => w.op).filter(op => !isEmptyOp(op))
  await sentOnline(room, ops)
}

/**
 * Send a Downtime step (ADR-063 §6) to its room, and fail if it does not
 * land: the pilot's step op and the mech's share in one batch, each with a
 * stable id (`downtimeStepOpId`), so a step sent twice (a reload, a second
 * tab, a slow read) applies nothing the second time. The step op goes even
 * when it changes nothing (Skip still takes the step); the mech's only with a
 * change. Never queued: Downtime is the table's, so its caller refuses it
 * off `live` (`useGuardedWrite`), and with no room open it fails as offline.
 * One whose line dies stays out and goes again: its answer is still true then.
 * True when this call took the step: the room's `ack` names the step op
 * among those it applied, not among those that had landed before.
 */
export async function sendStep(
  gameId: string | null,
  step: OpInput,
  also: readonly OpInput[] = []
): Promise<boolean> {
  const room = await roomFor(gameId)
  const ops = [step, ...also.filter(op => !isEmptyOp(op))]
  const fresh = await room.submit(ops)
  return fresh.includes(step.id)
}
