/**
 * The card's pure cell and stat builders: what the sub-header row, the header's
 * stat cluster and the Bonus-per-Tech-Level box say, computed from the entity
 * without rendering anything.
 *
 * Split out of `ReferenceEntityCard.tsx`. Everything here is a
 * function of its arguments, so it is tested directly rather than through a
 * rendered card.
 */

import type {
  FacetCell,
  RefEnumSchemaName,
  RefMetaEntity,
  RefObjectBonusPerTechLevel,
  RefObjectChoice,
  RefObjectContentBlock
} from 'salvageunion-reference'
import {
  facetCells,
  getMinimumTechLevel,
  isDoEntity,
  laneMeasure,
  naturalContext,
  schemaDomain,
  techLevelLabel
} from 'salvageunion-reference'
import type { StatItem } from '../../containers/statsBarTypes'
import type { ChoiceSelections } from '../choiceCard/choiceSelectionHelpers'
import { buildReferenceEntityStats } from '../referenceEntityStatsConfig'
import type { CardFacetCell } from './facetSplit'
import type { ActionFields } from './referenceEntityCardTypes'

/** The "modified stats" colour — a choice-touched or TL-scaled cell's border.
 * Ink, not rust: rust is an action's colour (ruleset §3.1), and a player's
 * change reads as `Stat`'s heavier solid `modified` frame, never the pencil
 * dash (pencil means the dash, ruleset §1, §3.9; ADR-026 §5). The sub-header
 * renders its cells as text today, so this marks the data
 * and draws nothing yet. */
const MODIFIED = 'var(--color-ink)'

/**
 * A facet of the entity model (`facetCells` in `salvageunion-reference`) as a
 * sub-header cell: a named rule keeps its glossary hovercard, and a facet a
 * choice or the Tech Level changed wears the modified border.
 */
function toSubHeaderCell(cell: FacetCell): CardFacetCell {
  return {
    key: cell.key,
    label: cell.label,
    ...(cell.value !== undefined ? { value: cell.value } : {}),
    ...(cell.mention ? { entityRef: cell.mention } : {}),
    ...(cell.modified ? { borderColor: MODIFIED } : {}),
    facet: {
      kind: cell.kind,
      ...(cell.short ? { short: cell.short } : {}),
      ...(cell.shortValue ? { shortValue: cell.shortValue } : {}),
      ...(cell.group ? { group: cell.group } : {}),
      ...(cell.actionType ? { actionType: cell.actionType } : {}),
      ...(cell.mention ? { mention: cell.mention } : {}),
      ...(cell.modified ? { modified: true as const } : {})
    }
  }
}

/** `bonusPerTechLevel` fields → "+N" label-first chips (zeros/absent dropped).
 * Each entry is [field, first word, second word]; the chip's label joins the
 * two ("Structure Points"), and a Damage cell carries the second as its unit. */
const BONUS_LABELS: [keyof RefObjectBonusPerTechLevel, string, string][] = [
  ['structurePoints', 'Structure', 'Points'],
  ['energyPoints', 'Energy', 'Points'],
  ['heatCapacity', 'Heat', 'Capacity'],
  ['systemSlots', 'System', 'Slots'],
  ['moduleSlots', 'Module', 'Slots'],
  ['cargoCapacity', 'Cargo', 'Capacity'],
  ['salvageValue', 'Salvage', 'Value']
]

export type BonusCell = { key: string; label: string; bottomLabel: string; value: string }

export function bonusCells(bonus: RefObjectBonusPerTechLevel): BonusCell[] {
  return BONUS_LABELS.flatMap(([field, top, bottom]) => {
    const amount = bonus[field]
    return typeof amount === 'number' && amount !== 0
      ? [{ key: `bonus-${field}`, label: top, bottomLabel: bottom, value: `+${amount}` }]
      : []
  })
}

/** What the entity's Tech Level resolves to once a host may be scaling it. */
export type TechScaling = {
  /**
   * EFFECTIVE tech level — the value that scales this entity: the Modification
   * choice cap (`cardinality.max.scalesWith: techLevel`) AND any `perTechLevel` datavalue
   * (e.g. Custom Sniper Rifle damage). The host `scalingParent.techLevel`
   * (controlled from without — the crawler level in the app) wins over the
   * entity's own base TL. Floors at the base TL — a granted item is never below
   * its own tech level.
   */
  effTechLevel: number | undefined
  /** The header TL cell: the EFFECTIVE level (base, or bumped by the external
   * `scalingParent` control) on a TL-scalable entity, else the base. */
  techLevelDisplay: number | 'B' | 'N' | 'C' | undefined
  /** Scaled above base — the TL cell wears the heavier solid `modified` frame. */
  techLevelModified: boolean
  /** A `perTechLevel` map (datavalue label, lowered → per-level increment) from
   * the entity's OWN datavalues, so a scaled value is highlighted as modified. */
  perTechLevelByLabel: Map<string, number>
  /** A datavalue that scales per Tech Level (e.g. Custom Sniper/Missile Damage
   * "+1 SP per Tech Level") is ALSO a Bonus-per-Tech-Level box (label / +N / unit). */
  dataValueBonuses: BonusCell[]
}

export function resolveTechScaling(
  entity: RefMetaEntity,
  techLevel: number | 'B' | 'N' | 'C' | undefined,
  entityChoices: RefObjectChoice[],
  scalingParent: Record<string, unknown> | undefined
): TechScaling {
  // A class-granted item's Tech Level is the crawler's ('C'): its floor (Mecha
  // Companion's "Tech 3 minimum", else 1) is the base its picks and damage
  // count from until a crawler names the level.
  const crawlerLevel = techLevel === 'C'
  const baseTechLevel =
    typeof techLevel === 'number'
      ? techLevel
      : crawlerLevel
        ? (getMinimumTechLevel(entity) ?? 1)
        : undefined
  const scalingTechLevel =
    typeof scalingParent?.techLevel === 'number' ? scalingParent.techLevel : undefined
  const resolvedTechLevel = scalingTechLevel ?? baseTechLevel
  const effTechLevel =
    resolvedTechLevel !== undefined && baseTechLevel !== undefined
      ? Math.max(baseTechLevel, resolvedTechLevel)
      : resolvedTechLevel
  const perTechLevelByLabel = new Map<string, number>()
  const dataValueBonuses: BonusCell[] = []
  for (const block of 'content' in entity ? (entity.content ?? []) : []) {
    if (Array.isArray(block.value)) {
      for (const dv of block.value) {
        if (typeof dv.perTechLevel === 'number' && dv.label != null) {
          const label = String(dv.label)
          perTechLevelByLabel.set(label.toLowerCase(), dv.perTechLevel)
          dataValueBonuses.push({
            key: `dvbonus-${label.toLowerCase()}`,
            label,
            bottomLabel: typeof dv.unit === 'string' ? dv.unit : '',
            value: `+${dv.perTechLevel}`
          })
        }
      }
    }
  }
  const isTechScalable =
    perTechLevelByLabel.size > 0 || entityChoices.some(c => typeof c.cardinality?.max === 'object')
  // A crawler-level item reads the crawler's number wherever a crawler names
  // it, scaling or not: that number IS its Tech Level.
  const techLevelDisplay =
    crawlerLevel && scalingTechLevel !== undefined
      ? effTechLevel
      : isTechScalable && !crawlerLevel
        ? (effTechLevel ?? techLevel)
        : techLevel
  const techLevelModified =
    isTechScalable &&
    baseTechLevel !== undefined &&
    effTechLevel !== undefined &&
    effTechLevel > baseTechLevel
  return {
    effTechLevel,
    techLevelDisplay,
    techLevelModified,
    perTechLevelByLabel,
    dataValueBonuses
  }
}

/**
 * The header's stat cluster.
 *
 * Stat LABELS are size-aware: `asCompact` (the default) abbreviates (SP,
 * Cargo, …); `asCompact: false` keeps the full value box's labels, which may
 * wrap two lines.
 */
export function buildHeaderStats(options: {
  entity: RefMetaEntity
  schemaName: RefEnumSchemaName | 'actions'
  /** The short `[label | value]` cells (default), or the full value box's two-line labels. */
  asCompact?: boolean
  /**
   * A compact head's budget (`chips-and-actions.md` C3): its Tech Level and the
   * one measure its context keeps (`laneMeasure`), every other measure left to
   * the full card, the Page and the Peek.
   */
  budget?: boolean
  /** Every stat, a chassis's included: the Peek prints them all. */
  every?: boolean
  /** Actions and pattern LISTING rows carry no header stats at all. */
  none: boolean
  techLevel: number | 'B' | 'N' | 'C' | undefined
  techLevelDisplay: number | 'B' | 'N' | 'C' | undefined
  techLevelModified: boolean
}): StatItem[] {
  const { entity, schemaName, asCompact = true, none, techLevel } = options
  const rawHeaderStats: StatItem[] = none
    ? []
    : buildReferenceEntityStats(entity, {
        compact: asCompact,
        // Never 'actions' here — an action takes the `none` branch above.
        schemaName: schemaName === 'actions' ? undefined : schemaName,
        techLevel,
        every: options.every
      })
  // TECH LEVEL is a header headline stat (value box), NOT a label pill — a
  // size-aware label ("Tech Level" full / "TL" compact), placed first in the
  // top-right cluster. `buildReferenceEntityStats` doesn't emit it, so add it.
  const techLevelStat: StatItem | undefined =
    !none && techLevel != null
      ? {
          key: 'tech-level',
          // Compact (horizontal) renders the SHORT form "TL" — the same
          // shortLabel treatment SP / EP / SV get, and the abbreviation players
          // actually use. Bare "Tech" was neither the full name nor the short
          // one. The full-size vertical value box keeps two-line "Tech" / "Level".
          label: asCompact ? 'TL' : 'Tech',
          bottomLabel: asCompact ? undefined : 'Level',
          value:
            options.techLevelDisplay === undefined
              ? ''
              : techLevelLabel(options.techLevelDisplay, getMinimumTechLevel(entity)),
          group: 'provenance' as const,
          // A TL-scalable item shows the EFFECTIVE level; a heavier solid `modified`
          // frame when above base (controlled from without via `scalingParent`).
          ...(options.techLevelModified ? { state: 'modified' as const } : {})
        }
      : undefined
  const stats = [
    ...(techLevelStat ? [techLevelStat] : []),
    // ATOM MODEL: compact = horizontal cells + SHORTFORM labels (SP, TL, Cargo, …).
    // Non-compact = the vertical value box with FULL two-line labels — the
    // slotsRequired stat reads "Slots" / "Required".
    ...rawHeaderStats
  ]
  if (!options.budget) return stats
  const nature = schemaName === 'actions' || isDoEntity(entity) ? 'do' : 'have'
  const context = naturalContext({ domain: schemaDomain(schemaName), nature })
  const lane = laneMeasure(
    context,
    stats.map(stat => stat.label)
  )
  return stats.filter(stat => stat.key === 'tech-level' || stat.label === lane)
}

/**
 * The SUB-HEADER cells — action type/range/damage/traits, then entity traits,
 * then every datavalue, with anything a choice or the Tech Level changed
 * marked "modified". The facets and their order are the entity model's
 * (`facetCells`, E17); this shapes them for the sub-header.
 *
 * CHOICE PLACEMENT: EVERYTHING INLINE — every choice
 * renders in the BODY, at its prose, in both modes; no choice is ever hoisted
 * to this row.
 */
export function resolveSubHeaderCells(options: {
  entity: RefMetaEntity
  entityName: string
  /** The entity's own action fields, when the card IS an action. */
  action: ActionFields | undefined
  /** The lone action that folds into this entity's body, if any. */
  foldedAction: (ActionFields & { name?: string; content?: RefObjectContentBlock[] }) | undefined
  entityChoices: RefObjectChoice[]
  selections: ChoiceSelections | undefined
  perTechLevelByLabel: ReadonlyMap<string, number>
  effTechLevel: number | undefined
}): CardFacetCell[] {
  return facetCells({
    entity: options.entity,
    entityName: options.entityName,
    action: options.action,
    foldedAction: options.foldedAction,
    choices: options.entityChoices,
    selections: options.selections,
    perTechLevelByLabel: options.perTechLevelByLabel,
    effTechLevel: options.effTechLevel
  }).map(toSubHeaderCell)
}
