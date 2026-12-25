/**
 * What every room shares (ADR-064): its migrated SQL, its shared rows and
 * their retry, its sockets and its half of the handoff. `./rooms.ts` has the
 * two kinds.
 */

import { DurableObject } from 'cloudflare:workers'
import type { WebSocket as RoomSocket } from '@cloudflare/workers-types'
import type { RoomDump, RoomMigrations, RoomSql } from 'kithtown/kith/worker/rooms'
import { dumpRoom, loadRoom, migrateRoom, storageSql } from 'kithtown/kith/worker/rooms'
import { defectAnswer, readClientMessage, UNREADABLE } from '../rooms/game/feed'
import type { LeaseOutcome, UnitHome, UnitParcel } from '../rooms/handoff'
import { PING, PONG, ROOM_PROTOCOL } from '../rooms/presence'
import type { ClientMessage } from '../rooms/protocol'
import { loadCrewReference } from '../rooms/vitals'
import { reportError } from './errorReports'
import { LEASE_SETTLE_MS, settleStaleOffers } from './leaseAlarm'
import type { PilotsOnKith } from './pilotsOnKith'
import { sendQuietly } from './roomSockets'
import { homeOf } from './roomStubs'
import type { RoomPublisher } from './shared/roomRows'
import { sharedDb } from './shared/roomRows'
import { bumpUsage } from './shared/signals'

type RoomHealth = { schema: number }

/** How long a room waits to write its shared rows again after a write failed. */
const PUBLISH_RETRY_MS = 60_000

/** workerd's global; this workspace's types are the DOM's. */
declare const WebSocketPair: typeof import('@cloudflare/workers-types').WebSocketPair

declare const WebSocketRequestResponsePair: typeof import('@cloudflare/workers-types').WebSocketRequestResponsePair

/** Set by the Worker, never by a client: `serveGameSocket` overwrites them. */
export const MEMBER_HEADER = 'x-su-member'

/** workerd's `DurableObjectState` and `Env`, however the program types `cloudflare:workers`. */
export type RoomState = ConstructorParameters<typeof DurableObject>[0]
export type RoomEnv = ConstructorParameters<typeof DurableObject>[1]

/** A room's half of the handoff, as its logic keeps it. */
export type RoomTransit = {
  [K in keyof UnitHome]: (...args: Parameters<UnitHome[K]>) => Awaited<ReturnType<UnitHome[K]>>
} & Parameters<typeof settleStaleOffers>[1]

export abstract class Room extends DurableObject<RoomEnv> implements UnitHome {
  protected readonly sql: RoomSql
  private schema = 0

  constructor(
    ctx: RoomState,
    env: RoomEnv,
    private readonly migrations: RoomMigrations
  ) {
    super(ctx, env)
    this.sql = storageSql(ctx.storage)
    // A line asked whether it is there is answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG))
    // Before the first request is delivered: no request sees an old schema,
    // and every snapshot's vitals and Downtime steps find the reference data.
    void ctx.blockConcurrencyWhile(async () => {
      this.schema = migrateRoom(this.sql, migrations)
      await loadCrewReference()
    })
  }

  health(): RoomHealth {
    return { schema: this.schema }
  }

  /** Every row the room keeps, for the nightly backup (`./shared/backups.ts`). */
  dump(): RoomDump {
    return dumpRoom(this.sql)
  }

  /**
   * Replace the room's storage with a backup (an admin's restore): every open
   * socket hears the restored room, and the shared rows follow.
   */
  restore(dump: RoomDump): void {
    loadRoom(this.sql, dump)
    this.broadcastSnapshots()
    this.published()
  }

  protected abstract readonly publisher: RoomPublisher

  /** Write every row this room publishes to the shared database now, before a call answers. */
  republish(): Promise<{ sheets: number; homebrew: number }> {
    return this.publisher.republish()
  }

  /** A Campaign's players on Kith.town; none for a player's own shelf. */
  protected pilots?: PilotsOnKith

  /** Who plays which pilot now, as Kith.town reads it to show it (`shared/kithPlayed.ts`). */
  pilotsShown(): ReturnType<PilotsOnKith['shown']> {
    return this.pilots?.shown() ?? null
  }

  /**
   * After a change: the shared rows follow, and each player's pilot on Kith.town, not
   * holding up the answer (no `waitUntil` in a Durable Object).
   */
  protected published(): void {
    void this.publisher.changed()
    this.pilots?.changed()
  }

  /**
   * Add one to a weekly usage signal (ADR-057 §1), off the answer's path: a
   * count that cannot land is reported and lost, never the act it counts.
   */
  protected countUsage(key: string): void {
    const db = sharedDb(this.env)
    if (db === undefined) return
    void bumpUsage(db, key).catch(error => reportError(error, { where: 'room.countUsage' }))
  }

  /** The shared rows, or a pilot on Kith.town, did not land: the alarm writes them again, unless it is due sooner anyway. */
  protected async publishLater(wait = PUBLISH_RETRY_MS): Promise<void> {
    const at = Date.now() + wait
    const due = await this.ctx.storage.getAlarm()
    if (due === null || due > at) await this.ctx.storage.setAlarm(at)
  }

  protected abstract readonly transit: RoomTransit

  /** Every open socket hears the room afresh; the shared rows follow. */
  protected abstract broadcastSnapshots(): void

  /**
   * One message from a socket the Worker let through, answered on that
   * socket. A defect is reported and still answered (`defectAnswer`), so the
   * client's write fails rather than waiting on an answer that never comes.
   */
  override webSocketMessage(ws: RoomSocket, message: string | ArrayBuffer): void {
    const [member] = this.ctx.getTags(ws)
    const said = member === undefined ? null : readClientMessage(message)
    if (member === undefined || said === null) {
      sendQuietly(ws, JSON.stringify(UNREADABLE))
      return
    }
    try {
      this.heard(ws, member, said)
    } catch (error) {
      reportError(error, { where: 'room.socket', said: said.type })
      sendQuietly(ws, JSON.stringify(defectAnswer(said)))
    }
  }

  /** One `ops` batch or `act` from `member`, answered on `ws`. */
  protected abstract heard(ws: RoomSocket, member: string, said: ClientMessage): void

  /**
   * Have the alarm settle whatever offer is still out in a minute, or sooner
   * when one is already due: a move tried again and again never puts off the
   * settling of the first. A move this room makes over its own `transit`,
   * past `offer`, waits for this first.
   */
  protected async settleLater(): Promise<void> {
    const at = Date.now() + LEASE_SETTLE_MS
    const due = await this.ctx.storage.getAlarm()
    if (due === null || due > at) await this.ctx.storage.setAlarm(at)
  }

  async offer(args: Parameters<UnitHome['offer']>[0]): Promise<UnitParcel> {
    await this.settleLater()
    return this.transit.offer(args)
  }

  accept(parcel: UnitParcel, actor: string, at: number): void {
    this.transit.accept(parcel, actor, at)
    this.broadcastSnapshots()
  }

  release(leaseId: string): void {
    this.transit.release(leaseId)
    this.broadcastSnapshots()
  }

  cancel(leaseId: string): void {
    this.transit.cancel(leaseId)
  }

  refuseLease(leaseId: string, at: number): LeaseOutcome {
    return this.transit.refuseLease(leaseId, at)
  }

  /** Settle the offers nobody answered, and write the shared rows again, in case the last write failed. */
  override async alarm(): Promise<void> {
    await settleStaleOffers(this, this.transit, this.ctx.storage, homeOf)
    try {
      await this.publisher.republish()
    } catch (error) {
      reportError(error, { where: 'room.republish' })
      await this.publishLater()
    }
    await this.pilots?.again()
  }

  /**
   * The member's socket, which the Worker let through (`MEMBER_HEADER`), or
   * null for a request that is not one.
   */
  protected socketMember(request: Request): string | null {
    const member = request.headers.get(MEMBER_HEADER)
    return request.headers.get('upgrade') === 'websocket' ? member : null
  }

  /** Accept a hibernatable socket tagged `tags`, its first message `first`. */
  protected openSocket(tags: string[], first: unknown): Response {
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1], tags)
    pair[1].send(JSON.stringify(first))
    return new Response(null, {
      status: 101,
      headers: { 'sec-websocket-protocol': ROOM_PROTOCOL },
      webSocket: pair[0]
    } as ResponseInit)
  }

  /** Wipe the room, leaving it as a new one: what is left of a Game that ended. */
  protected async wipe(): Promise<void> {
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
    this.schema = migrateRoom(this.sql, this.migrations)
  }
}
