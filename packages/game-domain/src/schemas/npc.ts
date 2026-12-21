import { z } from 'salvageunion-reference/zod'
import { containerFields } from './entity'
import { photoFields } from './photo'

/**
 * A built NPC: the fourth owned entity, beside pilots, mechs and crawlers
 * ([ADR-044](../../../../docs/ARCHITECTURE.md#decisions); the model is
 * `docs/architecture/npc-builder.md`).
 *
 * It combines the data's two NPC shapes. The stat block takes its names from
 * the standalone `npcs` entity (`NPCSchema` in salvageunion-reference): HP,
 * HP-or-SP, actions, traits, bio-salvage value. The identity takes its names
 * from a crawler crew member's live state (`CrawlerNpcStateSchema`) and the
 * book's crew choices: name, position, description, keepsake, motto, facts.
 *
 * Everything that comes from the book is a reference, never a copy (The app's
 * "refs, never copies"): an action is its slug, a trait is the package's
 * `Trait` (`{ type, amount? }`, `type` the `traits.json` name, as `npcs.json`
 * stores it), and nothing re-derives from `templateRef`. The prose the player
 * writes (`description`) is theirs; a template's own text is never copied in.
 */

/** A trait, in the package's own shape (`TraitSchema` in salvageunion-reference). */
export const NpcTraitSchema = z
  .object({
    type: z.string().min(1),
    amount: z.union([z.number().int().min(0), z.string()]).optional()
  })
  .strict()
export type NpcTrait = z.infer<typeof NpcTraitSchema>

/**
 * The Reference's denizens an NPC can be designed from (ADR-067 §2): a book
 * NPC, or any other kind the Opposition fields.
 */
export const NPC_TEMPLATE_KINDS = [
  'npcs',
  'squads',
  'creatures',
  'vehicles',
  'drones',
  'meld',
  'bio-titans'
] as const
export type NpcTemplateKind = (typeof NPC_TEMPLATE_KINDS)[number]

/** Where a built NPC started. Informational only: nothing re-derives from it. */
const NpcTemplateRefSchema = z
  .object({
    schema: z.enum([...NPC_TEMPLATE_KINDS, 'crawler-bays', 'crawlers']),
    slug: z.string().min(1)
  })
  .strict()
export type NpcTemplateRef = z.infer<typeof NpcTemplateRefSchema>

export const NpcSchema = z
  .object({
    id: z.string(),
    schemaVersion: z.literal(1),
    ...containerFields,
    /** The entity's own picture; see `PhotoSchema`. */
    ...photoFields,

    templateRef: NpcTemplateRefSchema.optional(),

    // Identity: the names match CrawlerNpcStateSchema and the crew choices.
    name: z.string().min(1),
    /** Role title ("Doc", "Union Quartermaster"). */
    position: z.string().optional(),
    description: z.string().optional(),
    keepsake: z.string().optional(),
    motto: z.string().optional(),
    facts: z.array(z.string()).optional(),
    /**
     * A crew slot's other choices, by the choice's name (today only the
     * Augmented A.I.'s "A.I. Personality"). Name, Description, Keepsake and
     * Motto have fields of their own above.
     */
    choiceValues: z.record(z.string(), z.string()).optional(),

    // Stat block: the names match NPCSchema.
    /**
     * Max HP (or SP). Zero is a real value: the Augmented crawler's A.I. has
     * none, and an NPC with max 0 is never shown as down.
     */
    hitPoints: z.number().int().min(0),
    damageType: z.enum(['HP', 'SP']),
    /** Action slugs into `actions.json`. Never text. */
    actions: z.array(z.string().min(1)),
    traits: z.array(NpcTraitSchema),
    bioSalvageValue: z.number().int().min(0).optional(),

    // Play state.
    /** Current HP. Absent is full, as on pilots. */
    currentHP: z.number().int().min(0).optional(),

    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict()

export type Npc = z.infer<typeof NpcSchema>
