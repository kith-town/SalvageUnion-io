import { z } from 'salvageunion-reference/zod'
import { containerFields } from './entity'
import { NPC_TEMPLATE_KINDS, NpcTraitSchema } from './npc'

/**
 * EncounterNpc — one tracked NPC instance on the GM encounter tray.
 * Persisted like every entity: the account room's
 * records when signed in, nowhere when not;
 * container-scoped via the nullable `gameId` (ADR-030 §2).
 *
 * The record stores a SLUG reference into salvageunion-reference (data
 * conventions: slugs, never UUIDs) plus the frozen add-time stats it needs to
 * run live (maxHp/statKind), so the tray keeps working even if the reference
 * lookup drifts. Multiple instances of the same reference NPC are expected —
 * each instance is its own record with its own name/HP/conditions.
 */

/** The reference schemas an encounter-tray NPC can be drawn from. */
export const ENCOUNTER_REF_SCHEMAS = [
  'npcs',
  'chassis',
  'squads',
  'creatures',
  'bio-titans',
  'vehicles',
  'meld',
  'drones'
] as const
const EncounterRefSchemaSchema = z.enum(ENCOUNTER_REF_SCHEMAS)

/**
 * The Mediator tables the tray can roll: Reaction, Morale and Retreat
 * (Workshop Manual p.268), and for an important NPC (p.255) its Critical
 * Damage or Critical Injury at 0 and a mech's Heat Check.
 */
const MediatorTableIdSchema = z.enum([
  'reaction',
  'morale',
  'retreat',
  'critical-damage',
  'critical-injury',
  'heat-check'
])

/**
 * Recorded result of a Mediator table roll (Reaction / Morale / Retreat).
 * Snapshot-safe plain data — same shape discipline as the mech's
 * HeatCheckResult. `label`/`value` are copied verbatim from the reference
 * roll-table entry at roll time.
 */
export const MediatorRollResultSchema = z
  .object({
    table: MediatorTableIdSchema,
    roll: z.number().int().min(1).max(20),
    /** Band label from the table entry (e.g. 'Friendly'), when present. */
    label: z.string().optional(),
    /** Full outcome text from the table entry. */
    value: z.string(),
    /** ISO timestamp of when this result was rolled. */
    rolledAt: z.string().datetime()
  })
  .strict()

export const EncounterNpcSchema = z
  .object({
    id: z.string(),
    schemaVersion: z.literal(1),
    ...containerFields,

    /** Which reference schema the NPC came from. */
    refSchema: EncounterRefSchemaSchema,
    /** Slug reference into salvageunion-reference (never a UUID). */
    refSlug: z.string(),
    /** Retired: never read, no longer written; kept optional so stored rows still parse. */
    refName: z.string().optional(),
    /**
     * Slug of the host's pattern it was drawn as (a chassis's mech pattern, a
     * Bio-Titan's variant), when one was picked; absent for the bare entity.
     */
    refPattern: z.string().optional(),
    /**
     * A saved mech pattern it was drawn as (the Mediator's own, or one shared
     * with the Game's crew), copied at add time: the tray keeps it however
     * its maker later edits, unshares or deletes it. `refSlug` is its chassis.
     */
    userPattern: z
      .object({
        name: z.string().min(1),
        systems: z.array(z.string()),
        modules: z.array(z.string())
      })
      .strict()
      .optional(),

    /**
     * Drawn from one of the Mediator's own designed NPCs (ADR-067 §1): a
     * snapshot of its stat block as it stood, actions as slugs, so the
     * instance never changes under a fight when the design is edited. Then
     * `refSlug` is empty and `maxHp`/`statKind` carry its HP or SP.
     */
    built: z
      .object({
        npcId: z.string().min(1),
        /** The design's name, whatever this instance is called. */
        name: z.string().min(1),
        actions: z.array(z.string().min(1)),
        traits: z.array(NpcTraitSchema),
        /**
         * The kind of denizen the design was built from (its template's
         * schema), so the row is chipped and salvaged as one. Absent for a
         * design from a book NPC, a crew slot or nothing, and on a snapshot
         * taken before kinds were kept: then it is an NPC.
         */
        kind: z.enum(NPC_TEMPLATE_KINDS).optional(),
        /** The design's Bio-Salvage Value, where it has one. */
        bioSalvageValue: z.number().int().min(0).optional(),
        /**
         * What the design's template is salvaged for: a Vehicle's or a Drone's
         * Scrap (p.246), a Meld's Nanite Salvage (p.288; 0 for the Behemoth).
         * Absent on a snapshot taken before it was kept, which leaves nothing.
         */
        techLevel: z.number().int().min(1).max(6).optional(),
        salvageValue: z.number().int().min(0).optional()
      })
      .strict()
      .optional(),

    /**
     * The encounter group it fights in (ADR-059 §5), copied with its name when
     * the encounter was run, so the tray keeps it after the encounter ends.
     * Absent, it fights alone.
     */
    group: z
      .object({ id: z.string().min(1), name: z.string().trim().min(1).max(40) })
      .strict()
      .optional(),

    /** Instance label (defaults to the reference name; e.g. 'Raider 2'). */
    name: z.string(),

    /** Current HP/SP (whichever `statKind` says this NPC tracks). */
    currentHp: z.number().int().min(0),
    /** Max HP/SP captured from the reference entity at add time. */
    maxHp: z.number().int().min(0),
    /** Whether the track is Hit Points (organic) or Structure Points (mech-scale). */
    statKind: z.enum(['hp', 'sp']),

    /** Freeform condition ticks the table has established (add/remove). */
    conditions: z.array(z.string()),

    /**
     * Set once a downed wreck is salvaged or scrapped (Core Book pp.246, 248):
     * what was left of it is destroyed, so it cannot be salvaged twice.
     */
    salvaged: z.boolean().optional(),

    /**
     * A downed Mech's Mech Salvage roll (Core Book p.246), kept with the wreck
     * until it is salvaged, so the band and what it lets the salvager take
     * outlast leaving Mediate (r5 B1). Rolled again, the new roll replaces it.
     */
    salvageRoll: z
      .object({ roll: z.number().int().min(1).max(20), rolledAt: z.string().datetime() })
      .strict()
      .optional(),

    /**
     * A downed Meld's Nanite Salvage dice (Core Book p.288), a d20 for each
     * piece, kept as they fell: a haul refused is tried again with these.
     */
    naniteRolls: z.array(z.number().int().min(1).max(20)).max(100).optional(),

    /** Last Mediator table roll recorded against this NPC. */
    lastMediatorRoll: MediatorRollResultSchema.optional(),

    /**
     * An important NPC (Workshop Manual p.254-255): the Mediator tracks more
     * of it. A mech also tracks EP and Heat, frozen from its chassis when it
     * was marked, and any of them may roll its Critical table at 0.
     */
    important: z.boolean().optional(),
    currentEp: z.number().int().min(0).optional(),
    maxEp: z.number().int().min(0).optional(),
    currentHeat: z.number().int().min(0).optional(),
    heatCap: z.number().int().min(0).optional(),
    /** Its last Critical roll or Heat Check, kept apart from its Morale. */
    lastImportantRoll: MediatorRollResultSchema.optional(),

    /**
     * The Uses its limited actions have spent, by action id (r8 B3): what the
     * book's Uses trait counts, kept on the unit as a Pilot's are.
     */
    usesSpent: z.record(z.string(), z.number().int().min(0)).optional(),
    /**
     * The Titanic Actions a Bio-Titan has spent, and the initiative round they
     * were spent in (r8 B3): a later round has them all back.
     */
    titanicSpent: z
      .object({ round: z.number().int().min(0), spent: z.number().int().min(0) })
      .strict()
      .optional(),

    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict()

export type EncounterNpc = z.infer<typeof EncounterNpcSchema>
