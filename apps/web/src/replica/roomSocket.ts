/**
 * What the room sockets say, folded into the replica (`rooms/protocol.ts`):
 * the account room is the `account` scope and each Game room a scope of its
 * own (`gameScope`), so one room's snapshot never takes another's rows.
 *
 *  - `snapshot` serves the room's scope whole: every unit table, its links
 *    and each record table it keeps.
 *  - `applied` and `record` adopt one row, under the room's scope, when it is
 *    newer than the one held (`serve`).
 *  - `gone` and `recordGone` take the room's claim off one row.
 *  - `links` serves the room's whole link set.
 *  - The Scene, salvage area, Stop Sign, Opposition and
 *    running-encounter records go to `tableState.ts` instead.
 *
 * Framework-free: `RoomFeed` mounts the sockets (`openRoom`).
 */

import { ENTITY_KINDS } from 'game-domain/entityKinds'
import type { OpInput } from 'game-domain/ops/applyOp'
import type { SoftLink } from 'game-domain/schemas/softLink'
import { captureException } from '../lib/observability'
import { HERE_ACT, ROOM_PROTOCOL } from '../rooms/presence'
import type { RecordTable, RoomUnit, ServerMessage } from '../rooms/protocol'
import { ROOM_GONE, ServerMessageSchema } from '../rooms/protocol'
import type { LineWatch, Patience } from './line'
import { moreTime, noteRoomLine, OPEN_MS, watchLine, whenReached } from './line'
import { holdPresence } from './presence'
import type { Scope, Served, Table } from './replica'
import { release, serve } from './replica'
import { noteRoomChange } from './roomChanges'
import { dropSharedByLink, holdSharedByLink, putSharedByLink } from './sharedByLink'
import { WritesBlockedOffline } from './sync'
import { dropTableState, isStateTable, putTableState, serveTableState } from './tableState'

/**
 * The replica's table for each record table a room keeps. What the table
 * plays under, the table in play, and a Game's Opposition and running
 * encounter, are held apart, per room (`tableState.ts`).
 */
const RECORD_TABLE: Record<RecordTable, Table | null> = {
  patterns: 'mechPattern',
  encounters: 'encounter',
  npcTray: 'encounterNpc',
  opposition: null,
  mediator: null,
  scene: null,
  salvageArea: null,
  safety: null,
  session: null,
  game: null,
  members: null,
  seats: null,
  downtime: null,
  proposals: null,
  sentProposals: null,
  rolls: null,
  alerts: null,
  events: null,
  crew: null,
  sharing: null
}

type RoomLink = Extract<ServerMessage, { type: 'links' }>['links'][number]
type RoomRecord = Extract<ServerMessage, { type: 'record' }>['record']

/** A unit as served: its Game is the room's column, the authority over its body; its owner rides beside the body. */
function servedUnit(unit: RoomUnit): Served {
  return {
    table: unit.kind,
    row: { ...unit.body, id: unit.appId, gameId: unit.gameId },
    version: unit.updatedAt,
    headSeq: unit.headSeq,
    fieldSeqs: unit.fieldSeqs,
    owner: unit.owner
  }
}

function servedRecord(table: Table, record: RoomRecord): Served {
  return { table, row: { ...record.body, id: record.appId }, version: record.updatedAt }
}

function servedLink(link: RoomLink): Served {
  const row: SoftLink = {
    id: link.id,
    type: link.type as SoftLink['type'],
    from: link.from as SoftLink['from'],
    to: link.to as SoftLink['to'],
    ...(link.slot === undefined ? {} : { slot: link.slot as SoftLink['slot'] }),
    createdAt: link.createdAt
  }
  return { table: 'softLink', row, version: Date.parse(link.createdAt) }
}

/** Fold one message from the room serving `scope`; one that does not parse is reported and skipped. */
export function foldRoomMessage(scope: Scope, data: unknown): void {
  const parsed = ServerMessageSchema.safeParse(data)
  if (!parsed.success) {
    captureException(
      new Error('[replica] A room sent a message that does not parse', { cause: parsed.error })
    )
    return
  }
  const message = parsed.data
  switch (message.type) {
    case 'snapshot': {
      const records = Object.entries(message.records).flatMap(([name, rows]) => {
        const table = RECORD_TABLE[name as RecordTable]
        return table === null ? [] : [{ table, rows: rows ?? [] }]
      })
      serve(
        scope,
        [...ENTITY_KINDS, 'softLink', ...records.map(r => r.table)],
        [
          ...message.units.map(servedUnit),
          ...message.links.map(servedLink),
          ...records.flatMap(r => r.rows.map(record => servedRecord(r.table, record)))
        ]
      )
      serveTableState(scope, message.records)
      holdSharedByLink(scope, message.units)
      return
    }
    case 'applied':
      serve(scope, [], [servedUnit(message.unit)])
      putSharedByLink(scope, message.unit)
      return
    case 'gone':
      release(scope, message.kind, message.appId)
      dropSharedByLink(scope, message.appId)
      return
    case 'record': {
      const table = RECORD_TABLE[message.table]
      if (isStateTable(message.table)) putTableState(scope, message.table, message.record)
      else if (table !== null) serve(scope, [], [servedRecord(table, message.record)])
      return
    }
    case 'recordGone': {
      const table = RECORD_TABLE[message.table]
      if (isStateTable(message.table)) dropTableState(scope, message.table, message.appId)
      else if (table !== null) release(scope, table, message.appId)
      return
    }
    case 'links':
      serve(scope, ['softLink'], message.links.map(servedLink))
      return
    case 'presence':
      holdPresence(scope, message.here)
      return
    // A batch's answer is its socket's (`openRoom`).
    case 'ack':
    case 'declined':
      return
  }
}

/** Waits before reopening a dropped socket: doubling, at most 30 s. */
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]

/** A batch sent and not yet answered, keyed by its first op's id; a null refusal is its ack, with the ids it applied. */
type Batch = {
  ops: readonly OpInput[]
  replayed: boolean
  settle: (refusal: Error | null, fresh?: readonly string[]) => void
}

/** An act sent and not yet answered: its value when `answered`, or why not. */
type Pending = { resolve: (value: unknown) => void; reject: (refusal: Error) => void }

/** A room this tab holds open, to send its ops and its acts. */
export type Room = {
  /** One batch; `replayed` when it was made offline (the outbox's), which the room takes only on the player's own units. */
  /** Answers the op ids this batch applied; one that had landed before is not among them. */
  submit(ops: readonly OpInput[], options?: { replayed?: boolean }): Promise<readonly string[]>
  /** Do not send the batch opening with op `id` again: whoever sent it has been told, or keeps it. */
  withdraw?(id: string): void
  /** One named write the room decides (`salvageArea.spend`, …): its value, or a `RoomDeclined`. */
  act(name: string, args: unknown): Promise<unknown>
}

/** The open rooms, by Game id; the account room, which a Shelf unit writes through, under `ACCOUNT`. */
const open = new Map<string, Room>()
const ACCOUNT = ''

/** How many screens of this tab sit at each Game's table (`sitAt`). */
const seated = new Map<string, number>()

/** Tell a Game's room whether this tab sits at its table; a closed socket is told when it opens. */
function tellSeat(gameId: string): void {
  void open
    .get(gameId)
    ?.act(HERE_ACT, { here: (seated.get(gameId) ?? 0) > 0 })
    .catch(() => undefined)
}

/**
 * Sit at a Game's table while a screen of it is open (a Cockpit), so its
 * player counts as here; answers the stand. Several screens share one seat.
 */
export function sitAt(gameId: string): () => void {
  const was = seated.get(gameId) ?? 0
  seated.set(gameId, was + 1)
  if (was === 0) tellSeat(gameId)
  return () => {
    const now = (seated.get(gameId) ?? 1) - 1
    if (now > 0) seated.set(gameId, now)
    else {
      seated.delete(gameId)
      tellSeat(gameId)
    }
  }
}

/** Who hears a room's socket open (`onRoomOpen`). */
const opened = new Set<() => void>()

/**
 * Hear each time a room's socket opens, so a write held for it (the outbox)
 * can go now; answers the unsubscribe.
 */
export function onRoomOpen(listener: () => void): () => void {
  opened.add(listener)
  return () => opened.delete(listener)
}

/** Who hears a room refuse this tab's socket again and again (`onRoomRefused`). */
const refusedHeard = new Set<() => void>()

/**
 * How many sockets in a row a room may close before they open before the
 * session is asked whether it still stands: the Worker answers a socket whose
 * sign-in has lapsed with a 403, and a browser hides a failed upgrade's
 * status, so the only sign is that it never opens.
 */
export const REFUSALS_BEFORE_ASKING = 2

/**
 * Hear each time a room's socket closes before it opens, from the
 * `REFUSALS_BEFORE_ASKING`th time in a row, so the session can be asked
 * whether it has lapsed (`RoomFeed`); answers the unsubscribe.
 */
export function onRoomRefused(listener: () => void): () => void {
  refusedHeard.add(listener)
  return () => refusedHeard.delete(listener)
}

/** The longest a room waits for it. */
const READY_MS = 5_000

/** What a room waits for before it opens again after a close (`beforeReopening`). */
let ready: (() => Promise<unknown>) | null = null

/**
 * Have every room wait for `work` before it opens again after a close, so
 * what its first snapshot names people by is known by then, and run it again
 * once it is open; answers the undo.
 */
export function beforeReopening(work: () => Promise<unknown>): () => void {
  ready = work
  return () => {
    if (ready === work) ready = null
  }
}

/** The player's Games, as the Worker last listed them (`RoomFeed`); null before it answers. */
let games: ReadonlySet<string> | null = null

/**
 * Hold the player's Games as the Worker lists them, or null when unknown (the
 * feed is down). A changed list is heard as a room opening is, so a write held
 * for a Game the player has left can be told now.
 */
export function holdGames(gameIds: readonly string[] | null): void {
  games = gameIds === null ? null : new Set(gameIds)
  if (games !== null) for (const listener of opened) listener()
}

/** Whether `gameId` is a Game the player is known no longer to be in: it ended, or they left. */
export function gameGone(gameId: string | null): boolean {
  return gameId !== null && games !== null && !games.has(gameId)
}

/** A unit test's stand-in for each room it has not opened (`test/roomsStub.ts`); none in the app. */
let standIn: ((gameId: string | null) => Room | null) | null = null

/** Answer `roomOf` for every room not open with `rooms`: a unit test's seam, so its writes land. */
export function standInRooms(rooms: ((gameId: string | null) => Room | null) | null): void {
  standIn = rooms
}

/**
 * Hold `room` as the open account room, or let it go (null): a signed-out Play
 * trial's room in the tab (`play/trial/trialRoom.model.ts`), which no socket backs.
 */
export function holdTabRoom(room: Room | null): void {
  if (room === null) open.delete(ACCOUNT)
  else open.set(ACCOUNT, room)
}

/** The room a unit in `gameId` (null: on the Shelf) is written through, while its socket is open. */
export function roomOf(gameId: string | null): Room | null {
  return open.get(gameId ?? ACCOUNT) ?? null
}

/** `roomOf`, or in a unit test the stand-in for a room it has not opened. */
export function roomOrStandIn(gameId: string | null): Room | null {
  return roomOf(gameId) ?? standIn?.(gameId) ?? null
}

/** The rooms whose socket is opening or reopening (`openRoom`), by `open`'s key. */
const coming = new Map<string, Room>()

/**
 * The room at `key` is no longer opening, if `room` is the one opening it: a
 * socket closed after the same room was opened again (a remount, React's
 * double-run effect) must not take the new one's "coming" with it, or a write
 * made while the new socket opens would fail as offline.
 */
function notComing(key: string, room: Room): void {
  if (coming.get(key) === room) coming.delete(key)
}

/** How long a write waits for its room's socket to open before it fails as offline. */
export const ROOM_OPEN_WAIT_MS = 10_000

/**
 * The room `gameId`'s writes go through, waiting up to `waitMs` while its
 * socket is still opening: a page is `live` as soon as its session is, a
 * moment before its sockets are, so a write made then waits for the socket
 * instead of failing as offline. A unit test's stand-in answers too unless
 * `standIns` is false (`useTableAct` takes only an open room). Null when the
 * room is not open and none is coming.
 */
export async function roomReady(
  gameId: string | null,
  { standIns = true, waitMs = ROOM_OPEN_WAIT_MS }: { standIns?: boolean; waitMs?: number } = {}
): Promise<Room | null> {
  const now = standIns ? roomOrStandIn(gameId) : roomOf(gameId)
  if (now !== null || !coming.has(gameId ?? ACCOUNT)) return now
  return await new Promise(resolve => {
    const done = (room: Room | null) => {
      clearTimeout(timer)
      stop()
      resolve(room)
    }
    const timer = setTimeout(() => done(roomOf(gameId)), waitMs)
    const stop = onRoomOpen(() => {
      const room = roomOf(gameId)
      if (room !== null) done(room)
    })
  })
}

/** A batch or act the room declined: its reason is the refusal the player is shown. */
export class RoomDeclined extends Error {}

/**
 * Keep a socket open on the room at `path`, folding what it says into
 * `scope`, and reopen it after a drop: each reopening starts with a
 * snapshot, so nothing missed while away is lost. While open, it is the
 * room `roomOf(gameId)` sends ops through: a batch waits for its `ack` or
 * `declined`, and one in flight when the socket drops goes again when it reopens
 * (an op id is idempotent, so a batch the room had already applied is safe
 * to send again). An act waits for its `answered` or `refused`; one in flight
 * when the socket drops fails, saying it may have landed, and is never sent
 * again, since an act (spending a Supply) is not safe to repeat. A socket that
 * stops answering, or never opens, is given up as dropped (`line.ts`). One
 * the room closes for good (`ROOM_GONE`: the Game ended, or the player is no
 * longer in it) is not reopened. Answers its close.
 */
export function openRoom(path: string, scope: Scope, gameId: string | null = null): () => void {
  const url = new URL(path, window.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const waiting = new Map<string, Batch>()
  const acting = new Map<string, Pending>()
  const dropActs = () => {
    for (const pending of acting.values()) pending.reject(new WritesBlockedOffline('unanswered'))
    acting.clear()
  }
  // Nothing will answer these now: the edit fails as one made offline does,
  // rather than hang, and an outbox op stays queued for the next send.
  const settleWaiting = () => {
    for (const batch of waiting.values()) batch.settle(new WritesBlockedOffline('unanswered'))
    waiting.clear()
  }
  let socket: WebSocket | null = null
  /** The open socket's watch. */
  let watch: LineWatch | null = null
  const patience: Patience = { times: 1 }
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  /** Sockets in a row that closed before they opened. */
  let refused = 0
  let closed = false
  const send = ({ ops, replayed }: Pick<Batch, 'ops' | 'replayed'>) => {
    if (socket?.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify({ type: 'ops', ops, ...(replayed ? { replayed: true } : {}) }))
    watch?.sent()
  }
  const answer = (opIds: readonly string[], refusal: Error | null, fresh?: readonly string[]) => {
    const batch = waiting.get(opIds[0] ?? '')
    if (batch === undefined) return
    waiting.delete(opIds[0] as string)
    batch.settle(refusal, fresh)
  }
  let unheard: (() => void) | null = null
  const reconnect = () => {
    clearTimeout(retry)
    unheard?.()
    unheard = null
    if (ready === null) return connect()
    // An answer that never comes holds nothing up for long.
    const late = new Promise(resolve => {
      retry = setTimeout(resolve, READY_MS)
    })
    const go = () => {
      clearTimeout(retry)
      if (!closed) connect()
    }
    void Promise.race([ready(), late]).then(go, go)
  }
  const connect = () => {
    coming.set(gameId ?? ACCOUNT, room)
    const mine = new WebSocket(url.href, [ROOM_PROTOCOL])
    socket = mine
    let answered = false
    /** Give the socket up: its own close may not be heard for minutes. */
    const giveUp = () => {
      mine.onopen = null
      mine.onmessage = null
      mine.onclose = null
      mine.close()
      dropped(0)
    }
    // Begun on a network that carried nothing, it may hang long after that one is back.
    unheard?.()
    unheard = whenReached(() => {
      patience.times = 1
      giveUp()
      reconnect()
    })
    const slow = setTimeout(() => {
      moreTime(patience)
      giveUp()
    }, OPEN_MS * patience.times)
    socket.onopen = () => {
      answered = true
      clearTimeout(slow)
      unheard?.()
      unheard = null
      watch = watchLine({
        // Sitting (or not) at the table, said again: the one act that changes nothing.
        ask: () => {
          const args = { here: gameId !== null && seated.has(gameId) }
          mine.send(JSON.stringify({ type: 'act', id: 'line', name: HERE_ACT, args }))
          watch?.sent(true)
        },
        idle: () => gameId !== null && seated.has(gameId),
        patience,
        pending: () => waiting.size > 0 || acting.size > 0,
        dead: giveUp
      })
      // Its snapshot is owed: a line that never brings it is given up too.
      watch.sent()
      // Again now it is open: the answer from before may be a moment old.
      if (attempt > 0) void ready?.()
      refused = 0
      notComing(gameId ?? ACCOUNT, room)
      open.set(gameId ?? ACCOUNT, room)
      if (gameId !== null && seated.has(gameId)) tellSeat(gameId)
      for (const batch of waiting.values()) send(batch)
      for (const listener of opened) listener()
    }
    socket.onmessage = event => {
      // Only now does the line carry something: one that opens and stays silent is tried less often.
      attempt = 0
      // A last word on a socket this tab already closed opens nothing.
      if (!closed) noteRoomLine(room, true)
      read(event)
      watch?.heard()
    }
    const read = (event: { data: unknown }) => {
      let data: unknown
      try {
        data = JSON.parse(String(event.data))
      } catch {
        data = undefined
      }
      const reply = data as
        | {
            type?: unknown
            opIds?: string[]
            fresh?: string[]
            id?: string
            value?: unknown
            reason?: string
          }
        | undefined
      if (reply?.type === 'ack') answer(reply.opIds ?? [], null, reply.fresh ?? reply.opIds ?? [])
      else if (reply?.type === 'declined')
        answer(reply.opIds ?? [], new RoomDeclined(reply.reason ?? ''))
      else if (reply?.type === 'answered' || reply?.type === 'refused') {
        const pending = acting.get(reply.id ?? '')
        if (pending === undefined) return
        acting.delete(reply.id as string)
        if (reply.type === 'answered') pending.resolve(reply.value)
        else pending.reject(new RoomDeclined(reply.reason ?? ''))
      } else {
        foldRoomMessage(scope, data)
        // What a Game holds changed: its Games reads go again (`roomCalls.ts`).
        if (reply?.type !== 'presence') noteRoomChange()
      }
    }
    const dropped = (code: number) => {
      clearTimeout(slow)
      watch?.stop()
      watch = null
      if (open.get(gameId ?? ACCOUNT) === room) open.delete(gameId ?? ACCOUNT)
      holdPresence(scope, null)
      dropActs()
      if (code === ROOM_GONE) {
        // Nothing here is the player's now: what waited fails as an offline
        // write does, and their Games are read again, which unmounts this.
        closed = true
        settleWaiting()
        noteRoomChange()
      }
      if (closed) {
        notComing(gameId ?? ACCOUNT, room)
        noteRoomLine(room, null)
        return
      }
      // A write made before it is back waits for the socket, not failing as offline.
      coming.set(gameId ?? ACCOUNT, room)
      noteRoomLine(room, false)
      if (!answered && ++refused >= REFUSALS_BEFORE_ASKING)
        for (const listener of refusedHeard) listener()
      retry = setTimeout(reconnect, RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)])
      unheard?.()
      unheard = whenReached(reconnect)
    }
    socket.onclose = event => dropped(event.code)
  }
  const room: Room = {
    submit: (ops, options) =>
      new Promise((resolve, reject) => {
        const first = ops[0]
        if (first === undefined) return resolve([])
        // Closed for good, nothing would ever answer it.
        if (closed) return reject(new WritesBlockedOffline())
        const before = waiting.get(first.id)
        const batch: Batch = {
          // Asked again under an id still out, the first asking is the one that goes.
          ops: before?.ops ?? ops,
          replayed: before?.replayed ?? options?.replayed === true,
          settle: (refusal, fresh = []) => {
            // The same batch sent again (a Downtime step's): one answer is both's,
            // but only the first of them applied it.
            before?.settle(refusal, fresh)
            if (refusal === null) resolve(before === undefined ? fresh : [])
            else reject(refusal)
          }
        }
        waiting.set(first.id, batch)
        send(batch)
      }),
    withdraw: id => void waiting.delete(id),
    act: (name, args) =>
      new Promise((resolve, reject) => {
        if (socket?.readyState !== WebSocket.OPEN) return reject(new WritesBlockedOffline())
        const id = crypto.randomUUID()
        acting.set(id, { resolve, reject })
        socket.send(JSON.stringify({ type: 'act', id, name, args }))
        watch?.sent()
      })
  }
  noteRoomLine(room, false)
  connect()
  return () => {
    closed = true
    clearTimeout(retry)
    unheard?.()
    watch?.stop()
    noteRoomLine(room, null)
    notComing(gameId ?? ACCOUNT, room)
    if (open.get(gameId ?? ACCOUNT) === room) open.delete(gameId ?? ACCOUNT)
    holdPresence(scope, null)
    socket?.close(1000)
    settleWaiting()
    dropActs()
  }
}
