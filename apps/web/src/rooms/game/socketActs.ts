import { ENTITY_KINDS } from 'game-domain/entityKinds'
import { EntityRefSchema } from 'game-domain/schemas/entity'
import { CrewSlotSchema, SoftLinkSchema } from 'game-domain/schemas/softLink'
import { z } from 'salvageunion-reference/zod'
import type { ClientMessage, ServerMessage } from '../protocol'
import type { GameActAnswer, GameActName } from './acts'

/**
 * The acts a room's socket may send (`../protocol.ts`), each with the shape
 * its args must have. What the args mean (a known condition, a Tech Level in
 * range, a name not too long) is still the act's to refuse; every other act
 * is the Worker's to call.
 */
const NONE = z.unknown()
const ENTRY = z.looseObject({ id: z.string() })

const SET_PUBLIC = z.object({
  kind: z.enum(['pilot', 'mech', 'crawler', 'npc']),
  appId: z.string(),
  isPublic: z.boolean()
})

/** A unit made, or deleted, in the room it lives in; its body is the kind's schema's to check. */
const CREATE_UNIT = z.object({ id: z.string(), kind: z.enum(ENTITY_KINDS), body: z.unknown() })
const REMOVE_UNIT = z.object({ unitId: z.string() })
/** A link by its type, its ends and its slot (`LinkShape`). */
const LINK = z.object({
  link: z.object({
    type: SoftLinkSchema.shape.type,
    from: EntityRefSchema,
    to: EntityRefSchema,
    slot: CrewSlotSchema.optional()
  })
})

/** What either room takes for its units: making one, deleting one, and wiring them. */
const UNIT_ACTS = {
  createUnit: CREATE_UNIT,
  removeUnit: REMOVE_UNIT,
  drawLink: LINK,
  removeLink: LINK
}

/** A unit's Change Log, as the drawer reads it. */
const FOR_ENTITY = z.object({ entityId: z.string() })

/** The Campaign's rolls, newest first: the page after one. */
const ROLLS = z.object({ after: z.object({ at: z.number(), id: z.string() }).optional() })

/** A step of the Downtime checklist: the crew's, or a Pilot's. */
const TICK = z.object({ pilotId: z.string().optional(), step: z.string(), done: z.boolean() })

/** A Game room's: its units, its Stop Sign, its Downtime checklist, its rolls and a unit's Change Log. */
export const GAME_SOCKET_ACTS = {
  ...UNIT_ACTS,
  'safety.showStop': NONE,
  'safety.liftStop': NONE,
  'downtime.start': NONE,
  'downtime.end': NONE,
  'downtime.tick': TICK,
  'changeLog.rolls': ROLLS,
  'changeLog.forEntity': FOR_ENTITY,
  'publicSheet.setPublic': SET_PUBLIC
} satisfies Partial<Record<GameActName, z.ZodType>>

/** An account room's Shelf: the records its player keeps there, and who may read what. */
export const SHELF_ACTS = {
  'shelf.upsertMechPattern': z.object({ body: ENTRY }),
  'shelf.removeMechPattern': z.object({ patternId: z.string() }),
  'shelf.upsertEncounterNpc': z.object({ body: ENTRY }),
  'shelf.removeEncounterNpc': z.object({ npcId: z.string() }),
  'shelf.upsertEncounter': z.object({ body: ENTRY }),
  'shelf.removeEncounter': z.object({ encounterId: z.string() }),
  'shelf.setPatternVisibility': z.object({
    patternId: z.string(),
    visibility: z.enum(['private', 'link', 'game']),
    gameId: z.string().optional()
  }),
  'homebrew.setShared': z.object({ patternId: z.string(), shared: z.boolean() }),
  'publicSheet.setPublic': SET_PUBLIC
}

/** An account room's: its player's units, and its Shelf's records. */
export const ACCOUNT_SOCKET_ACTS = {
  ...UNIT_ACTS,
  ...SHELF_ACTS,
  'changeLog.forEntity': FOR_ENTITY
}

type ActMessage = Extract<ClientMessage, { type: 'act' }>
type SocketActs = Record<string, z.ZodType>
type Asked<A extends SocketActs> = {
  [N in keyof A & string]: { name: N; args: z.infer<A[N]> }
}[keyof A & string]

/** The act a socket asked for of `acts`, its args checked, or why the room will not run it. */
export function socketAct<A extends SocketActs>(
  message: ActMessage,
  acts: A
): Asked<A> | { refusal: string } {
  if (!Object.hasOwn(acts, message.name)) return { refusal: 'Not an act this room takes' }
  const args = acts[message.name]?.safeParse(message.args)
  if (args === undefined || !args.success) return { refusal: 'Not what that act takes' }
  return { name: message.name, args: args.data } as Asked<A>
}

/** What the sender of an act hears: its value, or why it was refused. */
export function actAnswer(id: string, answer: GameActAnswer<unknown>): ServerMessage {
  return answer.ok
    ? { type: 'answered', id, value: answer.value }
    : { type: 'refused', id, reason: answer.refusal }
}
