import { z } from 'salvageunion-reference/zod'
import { CargoLotSchema } from './cargoLot'
import { containerFields } from './entity'
import { ItemConditionMapSchema } from './itemCondition'
import { PartnerInstanceSchema } from './partner'
import { photoFields } from './photo'
import { ChoiceSelectionsSchema } from './pilot'

/**
 * chassisRef / systems / modules store SLUG references into
 * salvageunion-reference (e.g. "ghost-chassis"), the same convention as
 * encounter `refSlug`. They resolve through `salvageunion-reference/rules`
 * (`resolveChassisRef`, `resolveSystemRef`, `resolveModuleRef`) at the
 * rules/presentation layer.
 *
 * Optional fields read as their documented default when absent, so records
 * written before a field existed still parse.
 */

export const MechSchema = z
  .object({
    id: z.string(),
    schemaVersion: z.literal(1),
    name: z.string().min(1),

    /** Slug reference to a Chassis in salvageunion-reference */
    chassisRef: z.string(),

    /** Slugs of mech system items installed */
    systems: z.array(z.string()),

    /** Slugs of mech module items installed */
    modules: z.array(z.string()),

    /** Cargo lots carried in the mech. */
    cargoLots: z.array(CargoLotSchema),

    /**
     * The chassis pattern this mech started from, as a slug within `chassisRef`
     * (`startingPattern.ts`): provenance, never shown and never rewritten by a
     * rename. The mech's own name is its pattern's name.
     */
    startingPatternRef: z.string().optional(),

    /**
     * Slug of the one Chassis Ability a Fabricator's Chassis Modder (Core Book
     * p.64) added to this mech, e.g. "fast". It belongs to the machine; it is
     * in effect only while a pilot with Chassis Modder is seated. Absent: none.
     */
    moddedChassisAbility: z.string().optional(),

    /** Short freeform quirk note (the poster's "Quirk"). */
    quirk: z.string().optional(),

    /** Freeform appearance note (the poster's "Appearance"). */
    appearance: z.string().optional(),

    /** Freeform description of the build — what it is for and its story. */
    description: z.string().optional(),

    /**
     * Active condition labels, the mech's one conditions list (Vulnerable,
     * Prone, Burn, …). The Reactor's Shutdown, Vulnerable and Destroyed are
     * labels here too (`mechConditions.ts`).
     */
    conditions: z.array(z.string()),

    // ---------------------------------------------------------------------------
    // Cap overrides — absolute pins (ADR-022 amendment, Free Edit only).
    //
    // When present the stat SHOWS this value and stops tracking its derivation.
    // The derived total is still computed underneath so the sheet can render an
    // "overridden from N" callout and offer a one-click revert; it is never
    // persisted. Clearing the field resumes derivation.
    // ---------------------------------------------------------------------------
    /** Absolute pinned max Structure Points. */
    maxSpOverride: z.number().int().nonnegative().optional(),

    /** Absolute pinned max Energy Points. */
    maxEpOverride: z.number().int().nonnegative().optional(),

    /** Absolute pinned Heat Capacity. */
    maxHeatOverride: z.number().int().nonnegative().optional(),

    /** Absolute pinned Cargo Capacity. */
    maxCargoOverride: z.number().int().nonnegative().optional(),

    ...containerFields,
    /** The entity's own picture; see `PhotoSchema`. */
    ...photoFields,

    /** Which built-in template row this was spawned from. See `PilotSchema.seedRef`. */
    seedRef: z.string().optional(),

    /**
     * The saved mech pattern this mech was built from — the pattern's id, which
     * is also its `/p/pattern/:id` address. Creation provenance
     * only: the mech's own name is its pattern name, and editing the loadout
     * never clears this. Counts toward the pattern page's "mechs built from it".
     */
    sourcePattern: z.string().optional(),

    // ---------------------------------------------------------------------------
    // Live-play current stat tracking.
    // These are current values for the active session — separate from the chassis
    // defaults shown in MechSheet. When absent the sheet falls back to chassis
    // defaults as the display value; when set they represent the mech's current
    // live state (damage taken, resources spent, etc.).
    // ---------------------------------------------------------------------------
    /** Current structure points */
    currentSP: z.number().int().min(0).optional(),

    /** Current energy points (falls back to chassis energyPoints) */
    currentEP: z.number().int().min(0).optional(),

    /** Current heat level (absent means 0; see resolveGauge) */
    currentHeat: z.number().int().min(0).optional(),

    /**
     * Statted Drones this mech's CHASSIS ability fields — Little Sestra's Sestra
     * Drone, Big Brother's four Big Brother Drones. Distinct from a pilot's
     * ability-granted partners: these belong to the machine, not its pilot, and
     * their tech level is fixed by the stat block rather than tracking the Union
     * Crawler. Absent reads as none.
     */
    partners: z.array(PartnerInstanceSchema).optional(),

    /**
     * Per-system condition map. Keyed by system slug.
     * When absent or key missing, the display layer defaults to 'intact'.
     */
    systemConditions: ItemConditionMapSchema.optional(),

    /**
     * Per-module condition map. Keyed by module slug.
     * When absent or key missing, the display layer defaults to 'intact'.
     */
    moduleConditions: ItemConditionMapSchema.optional(),

    /**
     * Per-installed-item Uses (X) counters covering BOTH systems and modules
     * (trait glossary "Uses (X)"). Keyed by the installed item's
     * stable key — the item slug today, the loadout instance id once installed
     * items gain instance ids. Value = uses remaining. When absent or a key is
     * missing, the display layer falls back to the item's full Uses value.
     * All uses recharge after a week of Downtime.
     */
    itemUses: z.record(z.string(), z.number().int().min(0)).optional(),

    /**
     * The options chosen on an installed System or Module that asks a choice
     * (an Automated Weapon Turret's Turret Model), as a pilot's
     * `equipmentChoices`: keyed by the installed item's stable key (the same
     * key as `itemUses`: the item slug today, the loadout instance id once
     * installed items gain instance ids), then by choiceId → selected option
     * values. Optional: when absent or a key is missing, that item has no
     * selections made.
     */
    itemChoices: z.record(z.string(), ChoiceSelectionsSchema).optional(),

    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict()

export type Mech = z.infer<typeof MechSchema>
