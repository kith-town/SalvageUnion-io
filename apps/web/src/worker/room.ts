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
import { settleLease } from '../rooms/handoff'
import { PING, PONG, ROOM_PROTOCOL } from '../rooms/presence'
import type { ClientMessage } from '../rooms/protocol'
import { loadCrewReference } from '../rooms/vitals'
import { reportError } from './errorReports'
import { LEASE_SETTLE_MS, settleStaleOffers } from './leaseAlarm'
import { closeQuietly, sendQuietly } from './roomSockets'
import { homeOf } from './roomStubs'
import type { RoomPublisher } from './shared/roomRows'
import { sharedDb } from './shared/roomRows'
import { bumpUsage } from './shared/signals'

type RoomHealth = { schema: number }

/** How long a room waits to write its shared rows again after a write failed. */
const PUBLISH_RETRY_MS = 60_000

/** The close code of a server restarting, which a client answers by opening the socket again. */
const RESTARTING = 1012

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

  /** While `hold` waits, whether a write of the shared rows failed: its to write, not an alarm's. */
  private unlanded: boolean | null = null

  /** Once nothing this room set going is still to write. */
  protected quiet(): Promise<void> {
    return this.publisher.idle()
  }

  /** Between `hold` and the next socket, nothing a socket had sent is heard. */
  private held = false

  /**
   * Stop here while people move to their account ids (`./shared/personMove.ts`),
   * the Worker letting no request through: every socket closed for its client
   * to open again, every offer settled, the shared rows as the room has them,
   * and no alarm due. Answers the offers still out.
   */
  async hold(): Promise<number> {
    this.held = true
    for (const ws of this.ctx.getWebSockets()) closeQuietly(ws as RoomSocket, RESTARTING)
    for (const { leaseId, to } of this.transit.staleOffers(Number.MAX_SAFE_INTEGER)) {
      await settleLease(this, homeOf(to), leaseId, Date.now())
    }
    this.unlanded = false
    try {
      await this.quiet()
      if (this.unlanded || (await this.ctx.storage.getAlarm()) !== null)
        await this.publisher.republish()
    } catch (error) {
      await this.ctx.storage.setAlarm(Date.now() + PUBLISH_RETRY_MS)
      throw error
    } finally {
      this.unlanded = null
    }
    const out = this.transit.staleOffers(Number.MAX_SAFE_INTEGER).length
    // One made while this waited is still to settle, and the move stops for it.
    if (out > 0) await this.settleLater()
    else await this.ctx.storage.deleteAlarm()
    return out
  }

  /** Replace the room's storage, telling nobody: the move's own writes. */
  load(dump: RoomDump): void {
    loadRoom(this.sql, dump)
  }

  /** Empty a room nobody is named by: a rehearsal's, or a player's from before the move. */
  retire(): Promise<void> {
    return this.wipe()
  }

  protected abstract readonly publisher: RoomPublisher

  /** Write every row this room publishes to the shared database now, before a call answers. */
  republish(): Promise<{ sheets: number; homebrew: number }> {
    return this.publisher.republish()
  }

  /** After a change: the shared rows follow, not holding up the answer (no `waitUntil` in a Durable Object). */
  protected published(): void {
    void this.publisher.changed()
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

  /** The shared rows did not land: the alarm writes them again, unless it is due sooner anyway. */
  protected publishLater(): void {
    if (this.unlanded !== null) {
      this.unlanded = true
      return
    }
    const at = Date.now() + PUBLISH_RETRY_MS
    void this.ctx.storage.getAlarm().then(async due => {
      if (due === null || due > at) await this.ctx.storage.setAlarm(at)
    })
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
    if (this.held) return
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
      this.publishLater()
    }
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
    this.held = false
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
