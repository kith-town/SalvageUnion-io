import type { EntityKind } from 'game-domain/entityKinds'
import type { LinkShape } from 'game-domain/links/linkRules'
import type { OpInput } from '../ops'
import { entityLog } from '../ops'
import { answerOrRefuse } from '../refusal'
import type { AbsenceMark } from './absences'
import type { DowntimeTick } from './downtime'
import type { GameRoomLogic } from './gameRoomLogic'
import type { LogEntry } from './log'
import { noteReturned, owedTo } from './rejoin'
import type { RollsAfter } from './rolls'
import { rollsPage } from './rolls'
import type { Profile } from './roster'
import { seedTemplate } from './template'

/** Who is acting, in which Game, and when: the Worker vouches for the first, the room supplies the rest. */
type ActContext = { room: GameRoomLogic; actor: string; gameId: string; at: number }

/** A unit as a reader outside the room sees it (the bot's sheets, ADR-064 §5). */
export type UnitSheet = { id: string; kind: EntityKind; body: Record<string, unknown> }

/**
 * Every act a member can ask of the room, by name. The Worker forwards the
 * signed-in player as `actor`; the room takes the time itself, so a caller
 * cannot backdate an act, and names the Game itself, so a caller cannot
 * create one under another room's id.
 */
const GAME_ACTS = {
  // Both answer the template of the Game there: an earlier one's, where that stood already.
  create: (c: ActContext, a: { name: string; templateOrigin?: string; profile: Profile }) => {
    c.room.roster.create(c.actor, { ...a, gameId: c.gameId, at: c.at })
    return c.room.store.game()?.templateOrigin ?? null
  },
  createFromTemplate: (
    c: ActContext,
    a: { templateId: string; name?: string; profile: Profile }
  ) => {
    seedTemplate(c.room, c.actor, { ...a, gameId: c.gameId, at: c.at })
    return c.room.store.game()?.templateOrigin ?? null
  },
  read: (c: ActContext) => c.room.roster.read(c.actor, c.at),
  members: (c: ActContext) => c.room.roster.members(c.actor),
  /** The caller's own place here, or null: the room's word, which the shared rows trail. */
  membership: (c: ActContext): { mediator: boolean; joinedAt: number } | null => {
    const member = c.room.store.member(c.actor)
    return member && { mediator: member.mediator, joinedAt: member.joinedAt }
  },
  setMediator: (c: ActContext, a: { userId: string; mediator: boolean }) => {
    // Notes written before they had authors stay with whoever runs the table now.
    c.room.plan.settle(c.at)
    const already = c.room.store.member(a.userId)?.mediator === true
    c.room.roster.setMediator(c.actor, a.userId, a.mediator)
    if (a.mediator && !already) c.room.dropRunNotes()
  },
  updateSettings: (c: ActContext, a: { name?: string; description?: string }) =>
    c.room.roster.updateSettings(c.actor, a),
  updateProfile: (c: ActContext, a: { profile: Profile }) =>
    c.room.roster.updateProfile(c.actor, a.profile),
  inviteCode: (c: ActContext) => c.room.roster.inviteCode(c.actor, c.at),
  resetInvite: (c: ActContext) => c.room.roster.resetInvite(c.actor, c.at),
  redeem: (c: ActContext, a: { code: string; profile: Profile }) =>
    c.room.roster.redeem(c.actor, a.code, a.profile, c.at),
  // Rejoining after a removal (r6 C7): what is owed, then what came back.
  returning: (c: ActContext) => owedTo(c.room.store, c.actor),
  returned: (c: ActContext, a: { moved: string[]; quiet?: true }) =>
    noteReturned(c.room.store, c.room.units, c.actor, a.moved, c.at),

  createUnit: (c: ActContext, a: { id: string; kind: EntityKind; body: unknown }) =>
    c.room.units.create(c.actor, { ...a, at: c.at }),
  submit: (c: ActContext, a: { ops: OpInput[]; replayed?: boolean }) =>
    c.room.units.submit(c.actor, a.ops, { replayed: a.replayed === true }),
  units: (c: ActContext) => c.room.units.list(c.actor),
  links: (c: ActContext) => c.room.units.links(c.actor),
  assign: (c: ActContext, a: { unitId: string; userId?: string }) =>
    c.room.units.assign(c.actor, a.unitId, c.at, a.userId),
  unassign: (c: ActContext, a: { unitId: string }) =>
    c.room.units.unassign(c.actor, a.unitId, c.at),
  removeUnit: (c: ActContext, a: { unitId: string }) => c.room.units.remove(c.actor, a.unitId),
  drawLink: (c: ActContext, a: { link: LinkShape }) => c.room.units.drawLink(c.actor, a.link),
  removeLink: (c: ActContext, a: { link: LinkShape }) => c.room.units.removeLink(c.actor, a.link),
  setPrimaryCrawler: (c: ActContext, a: { crawlerId: string }) =>
    c.room.units.setPrimaryCrawler(c.actor, a.crawlerId),

  // The table's log, under the names a client's act carries, with their args.
  'changeLog.appendChangeLog': (c: ActContext, a: { entries: LogEntry[] }) =>
    c.room.log.append(c.actor, a.entries),
  'changeLog.events': (c: ActContext) => c.room.events.list(c.actor),
  'changeLog.rolls': (c: ActContext, a: { after?: RollsAfter | undefined }) =>
    rollsPage(c.room.store, c.actor, a.after),
  'changeLog.forEntity': (c: ActContext, a: { entityId: string }) =>
    entityLog(c.room.units.history(c.actor, a.entityId)),

  'safety.stopSign': (c: ActContext) => c.room.safety.stopSign(c.actor),
  'plan.get': (c: ActContext) => c.room.plan.read(c.actor),
  'plan.mine': (c: ActContext) => c.room.plan.readOwn(c.actor),
  'plan.set': (
    c: ActContext,
    a: { plan: unknown; was?: number[] | undefined; saveId?: string | undefined }
  ) => c.room.plan.write(c.actor, a.plan, c.at, a),
  'safety.showStop': (c: ActContext) => c.room.safety.showStop(c.actor, c.room.newId(), c.at),
  'safety.liftStop': (c: ActContext, a?: { shownAt: number }) =>
    c.room.safety.liftStop(c.actor, c.at, a?.shownAt),

  // The Downtime checklist: the Mediator starts and ends it, and each player ticks their own steps.
  'downtime.start': (c: ActContext) => c.room.downtime.start(c.actor, c.at),
  'downtime.end': (c: ActContext) => c.room.downtime.end(c.actor),
  'downtime.tick': (c: ActContext, a: DowntimeTick) => c.room.downtime.tick(c.actor, a),

  // Who is out, by the Mediator's own word. The Worker's to call: it asks Kith.town first.
  'absences.out': (c: ActContext) => c.room.absences.out(c.actor, c.at),
  'absences.mark': (c: ActContext, a: AbsenceMark) => c.room.absences.mark(c.actor, a, c.at),

  'publicSheet.setPublic': (
    c: ActContext,
    a: { kind: EntityKind; appId: string; isPublic: boolean }
  ) => c.room.units.setPublic(c.actor, a.kind, a.appId, a.isPublic),

  unitsFor: (c: ActContext): UnitSheet[] => {
    const crawler = c.room.units.primaryCrawler()
    return c.room.units
      .list(c.actor)
      .filter(u => u.ownerId === c.actor || u.id === crawler?.id)
      .map(sheetOf)
  },
  unit: (
    c: ActContext,
    a: { unitId: string }
  ): (UnitSheet & { ownerName: string | null }) | null => {
    const found = c.room.units.list(c.actor).find(u => u.id === a.unitId)
    if (found === undefined) return null
    const owner = c.room.roster.members(c.actor).find(m => m.userId === found.ownerId)
    return { ...sheetOf(found), ownerName: owner?.displayName ?? null }
  }
} satisfies Record<string, (c: ActContext, a: never) => unknown>

function sheetOf(u: UnitSheet): UnitSheet {
  return { id: u.id, kind: u.kind, body: u.body }
}

export type GameActName = keyof typeof GAME_ACTS
type Act<N extends GameActName> = (typeof GAME_ACTS)[N]
export type GameActArgs<N extends GameActName> = Parameters<Act<N>>[1]
export type GameActResult<N extends GameActName> = ReturnType<Act<N>>

/** The acts that change nothing a socket carries. */
export const GAME_READ_ACTS: ReadonlySet<GameActName> = new Set<GameActName>([
  'read',
  'members',
  'membership',
  'returning',
  'inviteCode',
  'units',
  'links',
  'changeLog.events',
  'changeLog.rolls',
  'changeLog.forEntity',
  'unitsFor',
  'unit',
  'safety.stopSign',
  'plan.get',
  'plan.mine',
  'plan.set',
  'absences.out',
  'absences.mark'
])

/** A refusal the player reads, apart from a defect, which the Worker logs. */
export type GameActAnswer<T> = { ok: true; value: T } | { ok: false; refusal: string }

/** Run one act; a `RoomRefusal` becomes an answer, anything else is a defect and throws. */
export function runAct<N extends GameActName>(
  context: ActContext,
  name: N,
  args: GameActArgs<N>
): GameActAnswer<GameActResult<N>> {
  if (!Object.hasOwn(GAME_ACTS, name)) throw new Error(`No Campaign act named ${String(name)}`)
  const act = GAME_ACTS[name] as (c: ActContext, a: GameActArgs<N>) => GameActResult<N>
  return answerOrRefuse(() => act(context, args))
}
