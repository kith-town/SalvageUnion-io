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
 * Messages that come close together are folded as one change (`BURST_MS`).
 *
 * Framework-free: `RoomFeed` mounts the sockets (`openRoom`).
 */

import { ENTITY_KINDS } from 'game-domain/entityKinds'
import type { OpInput } from 'game-domain/ops/applyOp'
import type { SoftLink } from 'game-domain/schemas/softLink'
import { captureException } from '../lib/observability'
import { PING, PONG, ROOM_PROTOCOL } from '../rooms/presence'
import type { RecordTable, RoomUnit, ServerMessage } from '../rooms/protocol'
import { ROOM_GONE, ServerMessageSchema } from '../rooms/protocol'
import type { LineWatch, Patience } from './line'
import { moreTime, noteRoomLine, OPEN_MS, watchLine, whenReached } from './line'
import { inOneChange } from './oneChange'
import type { Scope, Served, Table } from './replica'
import { release, serve } from './replica'
import { changesGames, noteRoomChange } from './roomChanges'
import { dropSharedByLink, holdSharedByLink, putSharedByLink } from './sharedByLink'
import { WritesBlockedOffline } from './sync'
import { dropTableState, isStateTable, putTableState, serveTableState } from './tableState'

/**
 * The replica's table for each record table a room keeps. A table's
 * own state is held apart, per room (`tableState.ts`).
 */
const RECORD_TABLE: Record<RecordTable, Table | null> = {
  patterns: 'mechPattern',
  encounters: 'encounter',
  npcTray: 'encounterNpc',
  safety: null,
  game: null,
  members: null,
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
    // Who sits at the table is shown nowhere.
    case 'presence':
    // A batch's answer is its socket's (`openRoom`).
    case 'ack':
    case 'declined':
      return
  }
}

/**
 * After a message, how long those behind it are gathered before they are folded, as one change
 * (`oneChange.ts`): a tab that wakes after a break gets a hundred at once.
 */
const BURST_MS = 16

/** Waits before reopening a dropped socket: doubling, at most 30 s. */
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]

/** What a batch is sent with. */
type SubmitOptions = {
  /** Made offline (the outbox's), which the room takes only on the player's own units. */
  replayed?: boolean
  /** Told of an edit that is in: its unit as the room has it since. */
  landed?: (unit: RoomUnit) => void
}

/** A batch sent and not yet answered, keyed by its first op's id; a null refusal is its ack, with the ids it applied. */
type Batch = {
  ops: readonly OpInput[]
  replayed: boolean
  /** The unit of its first op, as the room last said it since. */
  unit?: RoomUnit
  settle: (refusal: Error | null, fresh?: readonly string[]) => void
}

/** An act sent and not yet answered: its value when `answered`, or why not. */
type Pending = { resolve: (value: unknown) => void; reject: (refusal: Error) => void }

/** A room this tab holds open, to send its ops and its acts. */
export type Room = {
  /** One batch. Answers the op ids it applied; one that had landed before is not among them. */
  submit(ops: readonly OpInput[], options?: SubmitOptions): Promise<readonly string[]>
  /** Do not send the batch opening with op `id` again: whoever sent it has been told, or keeps it. */
  withdraw?(id: string): void
  /** One named write the room decides (`salvageArea.spend`, …): its value, or a `RoomDeclined`. */
  act(name: string, args: unknown): Promise<unknown>
}

/** The open rooms, by Game id; the account room, which a Shelf unit writes through, under `ACCOUNT`. */
const open = new Map<string, Room>()
const ACCOUNT = ''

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

/** A room opened, or the player's Games are known anew (`myGames.ts`): what waited may go now. */
export function roomsHeard(): void {
  for (const listener of opened) listener()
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

/** A unit test's stand-in for each room it has not opened (`test/roomsStub.ts`); none in the app. */
let standIn: ((gameId: string | null) => Room | null) | null = null

/**
 * Answer `roomOf` for every room not open with `rooms`: a unit test's seam, so its writes land.
 * @testOnly
 */
export function standInRooms(rooms: ((gameId: string | null) => Room | null) | null): void {
  standIn = rooms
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
export class RoomDeclined extends Error {
  constructor(
    reason: string,
    /** The newer copy an edit ran into, where that is why: the two can be merged (`outbox.ts`). */
    readonly unit?: RoomUnit
  ) {
    super(reason)
  }
}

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
  /** Messages gathered behind the last one folded, in the order they came. */
  let gathered: (() => void)[] = []
  let burst: ReturnType<typeof setTimeout> | undefined
  /** Fold what was gathered as one change. One that fails is reported, and the rest still land. */
  const foldGathered = () => {
    clearTimeout(burst)
    burst = undefined
    const messages = gathered
    gathered = []
    if (messages.length === 0) return
    inOneChange(() => {
      for (const fold of messages) {
        try {
          fold()
        } catch (error) {
          captureException(error)
        }
      }
    })
    burst = setTimeout(foldGathered, BURST_MS)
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
        ask: () => {
          mine.send(PING)
          watch?.sent(true)
        },
        // A Campaign's quiet line still owes its Stop Sign: a dead one would never bring it.
        idle: () => gameId !== null,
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
      for (const batch of waiting.values()) send(batch)
      roomsHeard()
    }
    socket.onmessage = event => {
      // Only now does the line carry something: one that opens and stays silent is tried less often.
      attempt = 0
      // A last word on a socket this tab already closed opens nothing.
      if (!closed) noteRoomLine(room, true)
      if (event.data !== PONG) hear(event)
      watch?.heard()
    }
    const hear = (event: { data: unknown }) => {
      gathered.push(() => read(event))
      if (burst === undefined) foldGathered()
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
            reread?: unknown
            op?: { seq?: number | null; patch?: object }
            unit?: RoomUnit
          }
        | undefined
      if (reply?.type === 'ack') answer(reply.opIds ?? [], null, reply.fresh ?? reply.opIds ?? [])
      else if (reply?.type === 'declined')
        answer(reply.opIds ?? [], new RoomDeclined(reply.reason ?? '', reply.unit))
      else if (reply?.type === 'answered' || reply?.type === 'refused') {
        const pending = acting.get(reply.id ?? '')
        if (pending === undefined) return
        acting.delete(reply.id as string)
        if (reply.type === 'answered') pending.resolve(reply.value)
        else pending.reject(new RoomDeclined(reply.reason ?? ''))
      } else {
        foldRoomMessage(scope, data)
        if (reply?.type === 'applied' && reply.unit !== undefined)
          for (const batch of waiting.values())
            if (batch.ops[0]?.unitId === reply.unit.appId) batch.unit = reply.unit
        // What a Game holds changed: its Games reads go again (`roomCalls.ts`).
        if (changesGames(reply)) noteRoomChange()
      }
    }
    const dropped = (code: number) => {
      // What came before the close still counts: an answer among it settles its write.
      foldGathered()
      clearTimeout(slow)
      watch?.stop()
      watch = null
      if (open.get(gameId ?? ACCOUNT) === room) open.delete(gameId ?? ACCOUNT)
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
            if (refusal !== null) return reject(refusal)
            if (batch.unit !== undefined) options?.landed?.(batch.unit)
            resolve(before === undefined ? fresh : [])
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
    foldGathered()
    clearTimeout(burst)
    closed = true
    clearTimeout(retry)
    unheard?.()
    watch?.stop()
    noteRoomLine(room, null)
    notComing(gameId ?? ACCOUNT, room)
    if (open.get(gameId ?? ACCOUNT) === room) open.delete(gameId ?? ACCOUNT)
    socket?.close(1000)
    settleWaiting()
    dropActs()
  }
}
