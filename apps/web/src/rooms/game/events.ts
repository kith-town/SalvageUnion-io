import type { LinkShape } from 'game-domain/links/linkRules'
import { readSource } from '../ops'
import { unsetVital } from '../vitals'
import type { GameActName } from './acts'
import type { NamesNow, Stored } from './eventLines'
import {
  conditionChanges,
  crewedLabel,
  eventOf,
  mergeLine,
  namedNow,
  namesOf,
  signedBy,
  UNDO_SOURCE,
  VITALS,
  vitalLine,
  withSaid
} from './eventLines'
import type { EventsBefore } from './eventsBefore'
import { eventsBefore } from './eventsBefore'
import { isPrivateRoll, isRevealedRoll, rollLineFor } from './log'
import { STOP_SAID } from './safety'
import type { GameStore, StoredOp } from './store'
import type { TableEvent, TableEventKind } from './tableEvent'
import { MERGE_MS } from './tableEvent'
import type { SubmitResult } from './units'
import { unitName } from './units'

export type { EventsBefore } from './eventsBefore'

/** The most events a room keeps; older ones are dropped as new ones land. */
const KEPT = 600

/** The most events a read returns, but the live session's, which are all served (r6 A8). */
const SERVED = 200

export type { TableEvent, TableEventKind } from './tableEvent'
export { isMirrored } from './tableEvent'

export class GameEvents {
  constructor(
    private readonly store: GameStore,
    private readonly newId: () => string
  ) {}
  private readonly namesNow: NamesNow = userId => namesOf(this.store)(userId)

  /**
   * The newest events, newest first, and every one of the live session, so a
   * member who joins mid-session reads it from its start (r6 A8); a private
   * one only for a Mediator.
   */
  list(actor: string): TableEvent[] {
    const member = this.store.member(actor)
    if (member === null) return []
    const started = Number(this.store.rows('select started_at from session')[0]?.started_at ?? 0)
    const inSession =
      started === 0
        ? 0
        : this.store.rows(
            `select count(*) as n from change_log where field in ('event', 'roll', 'alert') and ts >= ?`,
            started
          )[0]?.n
    return this.store
      .rows(
        `select * from change_log where field in ('event', 'roll', 'alert')
         order by ts desc, id limit ?`,
        Math.min(KEPT, Math.max(SERVED, Number(inSession ?? 0)))
      )
      .map(row => this.read(row, member.mediator, actor))
      .filter(event => event.private !== true || member.mediator)
  }

  /** What `after` needs from before the act ran (`eventsBefore.ts`). */
  before(name: GameActName, args: unknown): EventsBefore {
    return eventsBefore(this.store, name, args)
  }

  /**
   * Note what an act that succeeded did, and answer the events it wrote or
   * rewrote (a merged repeat keeps its id), oldest first.
   */
  after(
    actor: string,
    name: GameActName,
    args: unknown,
    value: unknown,
    before: EventsBefore,
    at: number
  ): TableEvent[] {
    const a = (args ?? {}) as Record<string, unknown>
    const who = this.memberName(actor)
    const unit = (id: unknown) => this.unitLabel(String(id))
    const say = (kind: TableEventKind, text: string, key = text) => [
      this.note(actor, at, { kind, text, key })
    ]
    switch (name) {
      case 'submit':
        return this.vitals(actor, value as SubmitResult, at)
      case 'assign': {
        const toId = typeof a.userId === 'string' ? a.userId : actor
        const text = `${unit(a.unitId)} is assigned to ${this.memberName(toId)}`
        return [this.note(actor, at, { kind: 'assign', text, key: text, ...lost(before, toId) })]
      }
      case 'unassign': {
        const text = `${unit(a.unitId)} is unassigned`
        return [this.note(actor, at, { kind: 'assign', text, key: text, ...lost(before, null) })]
      }
      case 'drawLink':
      case 'removeLink': {
        const link = a.link as LinkShape
        // A mech and its pilot: their Mech, so "assigned to" stays a person's word (r5 B14);
        // parked until they board it, never "flies", which reads as aboard (r7 C9).
        if (link.type === 'mech-to-pilot') {
          const mech = unit(link.from.id)
          const pilot = unit(link.to.id)
          return say(
            'assign',
            name === 'drawLink'
              ? `${mech} is ${pilot}’s Mech, parked`
              : `${mech} is no longer ${pilot}’s Mech`
          )
        }
        const verb = name === 'drawLink' ? 'is assigned to' : 'is unassigned from'
        return say('assign', `${unit(link.from.id)} ${verb} ${unit(link.to.id)}`)
      }
      case 'setMediator': {
        // Standing down says nothing: the line that matters is who runs the table now.
        if (a.mediator !== true) return []
        const text = `${this.memberName(String(a.userId))} now mediates this Campaign`
        return [this.note(actor, at, { kind: 'role', text, about: String(a.userId) })]
      }
      case 'redeem':
        return value === 'joined' ? say('join', `${who} joined the Campaign`) : []
      case 'returned': {
        // Rejoining brought their units back (r6 C7); a hidden Game shown again does so quietly.
        const back = a.quiet === true ? [] : (value as string[]).map(id => unit(id))
        return back.length === 0 ? [] : say('join', `${who} is back, with ${back.join(' and ')}`)
      }
      // A tick says nothing: the checklist shows it. Nor does a second press of either button.
      case 'downtime.start':
        return value === true ? say('downtime', `${who} began Downtime`) : []
      case 'downtime.end':
        return value === true ? say('downtime', `${who} ended Downtime`) : []
      case 'safety.showStop':
        // Nobody is named: who showed it stays in the room.
        return before.stop === true ? [] : [this.stopSign('up', at)]
      case 'safety.liftStop':
        // A lift of an older one leaves the one that is up.
        if (before.stop !== true || this.before(name, args).stop === true) return []
        // Lifted for someone else, the Feed says who lifted it (r5 A8); whoever
        // showed it lifting it themselves stays unnamed.
        return [this.stopSign('down', at, before.stopBy === actor ? null : actor)]
      default:
        return []
    }
  }

  /** The Stop Sign went up, or down, wherever that was: only one who `lifted` another's is named. */
  stopSign(now: 'up' | 'down', at: number, lifted: string | null = null): TableEvent {
    const by =
      lifted === null ? null : `${this.memberName(lifted)} lifted the Stop Sign. Play resumes.`
    return this.note(lifted, at, { kind: 'stop', text: by ?? STOP_SAID[now] })
  }

  /**
   * The Mediator removed a member (ADR-067 §3): a line for the table, as
   * their joining was (r3 A4). Written while the roster still names them.
   */
  removed(actor: string, userId: string, at: number): TableEvent {
    return this.note(actor, at, {
      kind: 'leave',
      text: `${this.memberName(userId)} was removed from the Campaign`,
      about: userId
    })
  }

  /** The room ended a forgotten group session (r8 B12): nobody did, so nobody is named. */
  endedIdle(at: number): TableEvent {
    return this.note(null, at, {
      kind: 'session',
      text: 'The group session ended after twelve hours with no play',
      session: 'end'
    })
  }

  /**
   * Seal every open line: the next repeat starts a new one. The room calls it
   * when it posts the lines to Discord, so a posted line is never rewritten.
   */
  seal(): void {
    for (const row of this.store.rows("select id, after from change_log where field = 'event'")) {
      const stored = JSON.parse(String(row.after)) as Stored
      if (stored.key === undefined) continue
      const { key: _, ...sealed } = stored
      this.store.rows(
        'update change_log set after = ? where id = ?',
        JSON.stringify(sealed),
        String(row.id)
      )
    }
  }

  private vitals(actor: string, result: SubmitResult, at: number): TableEvent[] {
    if (!result.ok) return []
    const out: TableEvent[] = []
    for (const id of result.fresh) {
      const op = this.store.op(id)
      if (op === null || op.state !== 'applied') continue
      const who = crewedLabel(this.store, op.unitId, this.unitLabel(op.unitId))
      const undo = readSource(op.source).source === UNDO_SOURCE
      for (const [field, label] of Object.entries(VITALS)) {
        const to = op.patch[field]
        if (typeof to !== 'number') continue
        // A vital never written reads its start: the line always says "from" (L10).
        const was = op.before?.[field]
        const from = typeof was === 'number' ? was : unsetVital(this.store, op.unitId, field)
        if (from === to) continue
        // A − / + nudge folds into the line before it; a hit (any larger
        // change) is its own line, and ends the nudged line it follows (r2 I3).
        const key = `v:${op.unitId}:${field}`
        const nudge = !undo && (from === null || Math.abs(to - from) === 1)
        const vital = {
          who,
          label,
          from,
          to,
          unitId: op.unitId,
          ...(undo ? { undo: true as const } : {})
        }
        out.push(
          this.note(actor, at, {
            kind: 'vitals',
            text: vitalLine(vital),
            ...(nudge ? { key } : { ends: key }),
            vital
          })
        )
      }
      out.push(...this.conditions(actor, op, who, at))
    }
    return out
  }

  /** A system or module switched to damaged, destroyed or back: a line each. */
  private conditions(actor: string, op: StoredOp, who: string, at: number): TableEvent[] {
    return conditionChanges(op.patch, op.before ?? {}).map(change =>
      this.note(actor, at, { kind: 'vitals', text: `${who} · ${change}` })
    )
  }

  /** Write one line, or rewrite the open line it repeats. */
  private note(actor: string | null, at: number, line: Stored): TableEvent {
    const next = withSaid(this.namesNow, actor, line)
    const open = next.key === undefined ? undefined : this.open(actor, next.key, at)
    if (open !== undefined) {
      const merged = mergeLine(open.stored, next)
      this.store.rows(
        'update change_log set after = ?, ts = ? where id = ?',
        JSON.stringify(merged),
        at,
        open.id
      )
      return eventOf(open.id, at, actor, merged)
    }
    const id =
      next.kind === 'stop' && next.text.includes('is up') ? `stop-up:${this.newId()}` : this.newId()
    this.store.rows(
      'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
      id,
      'event',
      JSON.stringify(next),
      'table',
      actor,
      at
    )
    this.prune()
    return eventOf(id, at, actor, next)
  }

  /** The open line `key` would repeat: the actor's newest, unsealed and recent. */
  private open(
    actor: string | null,
    key: string,
    at: number
  ): { id: string; stored: Stored } | undefined {
    const rows = this.store.rows(
      `select id, after, actor_id from change_log
       where field = 'event' and ts >= ? order by ts desc, id limit 20`,
      at - MERGE_MS
    )
    for (const row of rows) {
      const stored = JSON.parse(String(row.after)) as Stored
      if (stored.ends === key) return undefined
      if (stored.key !== key || (row.actor_id ?? null) !== actor) continue
      return { id: String(row.id), stored }
    }
    return undefined
  }

  private prune(): void {
    this.store.rows(
      `delete from change_log where field = 'event' and id not in
         (select id from change_log where field = 'event' order by ts desc, id limit ?)`,
      KEPT
    )
  }

  /**
   * One row as `mediates` reads it: a veiled roll whole only for a Mediator.
   * `reader` is whose screen it is for; null for the line the table is told.
   */
  private read(
    row: Record<string, unknown>,
    mediates: boolean,
    reader: string | null = null
  ): TableEvent {
    const id = String(row.id)
    const ts = Number(row.ts)
    const actorId = row.actor_id == null ? null : String(row.actor_id)
    const after = typeof row.after === 'string' ? (JSON.parse(row.after) as unknown) : null
    if (row.field === 'event')
      return eventOf(id, ts, actorId, namedNow(after as Stored, actorId, this.namesNow))
    if (row.field === 'alert') {
      // Signed by name, as every line names a person (r8 A4).
      const by = actorId === null ? 'Mediator' : this.memberName(actorId)
      return { _id: id, ts, kind: 'alert', text: `${by} · ${String(after)}`, actorId }
    }
    const line = rollLineFor(after, mediates)
    const roller = actorId === null ? null : this.store.member(actorId)
    const rollerName = actorId === null ? null : (this.namesNow(actorId)?.name ?? null)
    return {
      _id: id,
      ts,
      kind: 'roll',
      text: actorId === reader ? line.description : signedBy(line.description, rollerName),
      actorId,
      ...(isPrivateRoll(after) ? { private: true as const } : {}),
      ...(line.veiled === true ? { veiled: true as const } : {}),
      ...(isRevealedRoll(after) ? { revealed: true as const } : {}),
      ...(roller?.mediator === true ? { mediator: true as const } : {})
    }
  }

  /** A member by name, else their place in the joining order (r7 A6): never a role. */
  private memberName(userId: string): string {
    return this.namesNow(userId)?.name ?? 'A member'
  }

  private unitLabel(unitId: string): string {
    const unit = this.store.unit(unitId)
    if (unit === null) return 'A unit'
    return unitName(unit) ?? (unit.kind === 'pilot' ? 'A Pilot' : `A ${unit.kind}`)
  }
}

/** Whose the unit was before an assignment moved it to `to`: nobody, when it stays theirs or was free. */
function lost(before: EventsBefore, to: string | null): { about?: string } {
  const holder = before.holder ?? null
  return holder === null || holder === to ? {} : { about: holder }
}
