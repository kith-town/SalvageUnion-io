/**
 * `toEntityModel` — an entity (and a player's instance of it) resolved ONCE
 * into everything a form draws. Pure: no React, no DOM, no CSS. The agreed
 * language is `docs/design-system/entity-display-language.md`.
 */

import {
  extractPatternActions,
  extractVisibleActions,
  getChassisAbilities,
  getChoices
} from '../actionResolution'
import { resolveDataValueForTechLevel } from '../contentBlockHelpers'
import { getMinimumTechLevel, getReferenceEntityName, getTechLevel } from '../entityFields'
import type { EntitySchemaName } from '../generated/schemaRegistry.generated'
import { actionCostCurrency } from '../helpers'
import { SalvageUnionReference } from '../index'
import { nameToSlug } from '../nameToSlug'
import type { ChoiceSelections } from '../resolveChoiceView'
import { resolveChoiceView } from '../resolveChoiceView'
import type {
  RefEntity,
  RefEnumSchemaName,
  RefMetaEntity,
  RefObjectAnyPattern,
  RefObjectChoice,
  RefObjectContentBlock
} from '../schemas/index'
import { getEntitySlug } from '../slug'
import { plainTraitText } from '../traitText'
import { entityArt } from './parts/art'
import type { NestedGroup } from './parts/children'
import {
  classAdvancement,
  classTrees,
  droneOwnLoadout,
  entityActions,
  nestedEntityGroups,
  patternGroups
} from './parts/children'
import { entityCite } from './parts/cite'
import { bookStats, entityStats, techLevelFact } from './parts/facts'
import { entityTone } from './parts/fill'
import {
  classKind,
  entityStamp,
  entityTypeLabel,
  isDoEntity,
  schemaDomain,
  tierNumeral
} from './parts/kind'
import { entityLead, firstParagraphText } from './parts/lead'
import { entityTable } from './parts/table'
import type { ActionFacets, FacetCell } from './parts/traits'
import { facetCells, formatCost, perTechLevelByLabel } from './parts/traits'
import type {
  EntityChildGroup,
  EntityInstance,
  EntityModel,
  EntityRef,
  Fact,
  TraitMention
} from './types'

function schemaNameOf(entity: RefMetaEntity): EntitySchemaName | undefined {
  return 'schemaName' in entity && typeof entity.schemaName === 'string'
    ? (entity.schemaName as EntitySchemaName)
    : undefined
}

/**
 * An entity as a ref, the name a form links and Peeks it by. A record with no
 * `id` is synthetic, never linked.
 */
export function entityRef(entity: RefMetaEntity, parentId?: string): EntityRef {
  const schemaName = schemaNameOf(entity) ?? 'npcs'
  const name = getReferenceEntityName(entity) ?? ('name' in entity ? String(entity.name) : '')
  const id = typeof entity.id === 'string' ? entity.id : ''
  if (!id) {
    const slug = nameToSlug(name)
    return { schemaName, id: `${parentId ?? ''}/${slug}`, slug, name, synthetic: true }
  }
  return { schemaName, id, slug: getEntitySlug(entity as RefEntity), name }
}

function groupsOf(groups: NestedGroup[], parentId: string): EntityChildGroup[] {
  return groups.map(({ label, entities }) => ({
    key: label.toLowerCase(),
    label,
    items: entities.map(child => entityRef(child, parentId))
  }))
}

/** Split the facet line (E17): the action type, the facts, the named rules. */
function splitFacets(cells: FacetCell[]): {
  actionType?: string
  mechActionType?: string
  facts: Fact[]
  traits: TraitMention[]
} {
  const types = cells.filter(c => c.kind === 'action-type')
  const mech = types.find(c => c.key === 'action-type-mech')?.actionType
  const own = types.find(c => c.key === 'action-type')?.actionType
  const facts = cells.flatMap((c): Fact[] =>
    c.kind === 'fact'
      ? [
          {
            key: c.key,
            label: c.label,
            short: c.short ?? c.label,
            value: c.value ?? '',
            ...(c.shortValue ? { shortValue: c.shortValue } : {}),
            group: c.group ?? 'action'
          }
        ]
      : []
  )
  const traits = cells.flatMap((c): TraitMention[] =>
    c.kind === 'trait' && c.mention
      ? [
          {
            name: c.label,
            ...(c.value !== undefined ? { param: c.value } : {}),
            schemaName: c.mention.schemaName,
            ...withRef(glossaryRef(c.mention.schemaName, c.mention.name))
          }
        ]
      : []
  )
  return {
    ...(own ? { actionType: own } : {}),
    ...(mech ? { mechActionType: mech } : {}),
    facts,
    traits
  }
}

/** "heat SPIKE" → "Heat spike": how the glossaries spell their names. */
function sentenceCase(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
}

/**
 * A glossary entry by name: exact, else in sentence case (the glossaries open
 * their names on a capital, "Heat spike"; rules text may print one in Title
 * Case or lower case). `undefined` when the glossary does not carry it, or is
 * not loaded.
 */

export function glossaryRef(
  schemaName: 'traits' | 'keywords',
  name: string
): EntityRef | undefined {
  if (!SalvageUnionReference.isLoaded(schemaName)) return undefined
  const entry =
    SalvageUnionReference.getByNameIn(schemaName, name) ??
    SalvageUnionReference.getByNameIn(schemaName, sentenceCase(name))
  return entry
    ? { schemaName, id: entry.id, slug: getEntitySlug(entry), name: entry.name }
    : undefined
}

function withRef(ref: EntityRef | undefined): { ref?: EntityRef } {
  return ref ? { ref } : {}
}

/**
 * A player's copy's prose: its datavalues row as the picks and the Tech Level
 * leave it (Custom Sniper Rifle "Damage 5 SP, Range Far"), so the text under
 * its head never restates the book's TL1 row beside chips that say otherwise.
 */
function copyProse(
  content: RefObjectContentBlock[],
  choices: RefObjectChoice[],
  selections: ChoiceSelections,
  effTechLevel: number | undefined
): RefObjectContentBlock[] {
  const at = content.findIndex(c => c.type === 'datavalues')
  const block = content[at]
  if (!block) return content
  const { datavalues } = resolveChoiceView({ content, choices }, selections)
  const row = datavalues.map(({ perTechLevel, ...dv }) =>
    perTechLevel === undefined
      ? dv
      : {
          ...dv,
          value:
            resolveDataValueForTechLevel({ ...dv, perTechLevel }, effTechLevel).value ?? dv.value
        }
  )
  return content.map((c, i) => (i === at ? { ...block, value: row } : c))
}

/**
 * Resolve an entity — or, with `view.pattern`, one of a chassis's patterns —
 * into its model. `instance` changes identity only where a player's copy
 * does: its title and whether it is user-made.
 */
export function toEntityModel(
  entity: RefMetaEntity,
  instance?: EntityInstance,
  view?: {
    pattern?: RefObjectAnyPattern
    /**
     * The choices `instance.selections` answer, when they are not the entity's
     * own: a carried item's self-action (Play's Custom Sniper Rifle line) is
     * changed by its item's choices.
     */
    choices?: RefObjectChoice[]
  }
): EntityModel {
  const pattern = view?.pattern
  const schemaName = (schemaNameOf(entity) ?? 'npcs') as RefEnumSchemaName | 'actions'
  const isAction = schemaName === 'actions'
  const entityName = getReferenceEntityName(entity) ?? ('name' in entity ? String(entity.name) : '')
  const baseRef = entityRef(entity)
  const techLevel = getTechLevel(entity)
  const nature = !pattern && isDoEntity(entity) ? 'do' : 'have'

  // The folded self-action supplies the facets, cost and table an entity
  // states as its own; an action states its own.
  // A mech pattern's difference is its loadout (`children`); a Bio-Titan
  // pattern's is the actions it adds, ahead of the ones it inherits.
  const { folded, others } = pattern
    ? {
        folded: undefined,
        others: extractPatternActions(pattern).length
          ? [...extractPatternActions(pattern), ...(extractVisibleActions(entity) ?? [])]
          : []
      }
    : entityActions(entity, entityName)
  const action = isAction ? (entity as ActionFacets) : undefined
  const costSource = action ?? (folded as ActionFacets | undefined)
  const cost =
    costSource?.activationCost != null
      ? formatCost(costSource.activationCost, actionCostCurrency(costSource))
      : undefined

  // A class-granted item's level is the crawler's ('C'): its floor (Mecha
  // Companion's Tech 3 minimum, else 1) is what its picks and damage count
  // from until a host names the level.
  const crawlerLevel = techLevel === 'C'
  const baseTechLevel =
    typeof techLevel === 'number'
      ? techLevel
      : crawlerLevel
        ? (getMinimumTechLevel(entity) ?? 1)
        : undefined
  const choices = view?.choices ?? getChoices(entity) ?? []
  const scalingByLabel = perTechLevelByLabel(entity)
  // A player's copy scales to its host's Tech Level, never below its own (as
  // the Card's `resolveTechScaling`), and only where something scales with it.
  const techScalable =
    scalingByLabel.size > 0 || choices.some(c => typeof c.cardinality?.max === 'object')
  // A crawler-level item reads its host's level scaling or not: that number
  // IS its Tech Level.
  const hostTechLevel = techScalable || crawlerLevel ? instance?.techLevel : undefined
  const effTechLevel =
    hostTechLevel === undefined
      ? baseTechLevel
      : baseTechLevel === undefined
        ? hostTechLevel
        : Math.max(baseTechLevel, hostTechLevel)
  const facets = splitFacets(
    pattern
      ? []
      : facetCells({
          entity,
          entityName,
          action,
          foldedAction: folded,
          choices,
          ...(instance?.selections ? { selections: instance.selections } : {}),
          perTechLevelByLabel: scalingByLabel,
          effTechLevel
        })
  )
  const stats = isAction ? [] : entityStats(entity, { schemaName, techLevel })
  const shownTechLevel =
    hostTechLevel !== undefined && effTechLevel !== undefined ? effTechLevel : techLevel
  const facts: Fact[] = [
    ...(!isAction && shownTechLevel != null
      ? [techLevelFact(shownTechLevel, getMinimumTechLevel(entity))]
      : []),
    ...stats,
    ...facets.facts
  ]

  const ownContent: RefObjectContentBlock[] =
    'content' in entity && Array.isArray(entity.content) ? entity.content : []
  const children: EntityChildGroup[] = pattern
    ? groupsOf(patternGroups(pattern), baseRef.id)
    : [
        ...groupsOf(nestedEntityGroups(entity), baseRef.id),
        ...(schemaName === 'drones' || schemaName === 'vehicles'
          ? groupsOf(
              Object.entries(droneOwnLoadout(entity)).flatMap(([key, entities]) =>
                entities.length > 0
                  ? [{ label: key === 'systems' ? 'Systems' : 'Modules', entities }]
                  : []
              ),
              baseRef.id
            )
          : [])
      ]
  const links = pattern ? [] : groupsOf(classTrees(entity), baseRef.id)
  const maxAbilities =
    !pattern && 'maxAbilities' in entity && typeof entity.maxAbilities === 'number'
      ? entity.maxAbilities
      : undefined
  const table = pattern ? undefined : entityTable(entity, folded, entityName)
  const patternLead = pattern ? firstParagraphText(pattern.content) : undefined
  const lead = pattern
    ? patternLead
      ? plainTraitText(patternLead)
      : undefined
    : entityLead(entity)
  const art = entityArt(entity)
  const tier = tierNumeral(entity)
  const kindMarker = classKind(entity)
  const userMade = instance?.userMade
  const title = instance?.title ?? (pattern ? pattern.name : entityName)

  return {
    ref: pattern ? { ...baseRef, pattern: pattern.name } : baseRef,
    title,
    kind: {
      stamp: pattern ? 'Pattern' : entityStamp(schemaName, entity),
      type: pattern ? 'Pattern' : entityTypeLabel(schemaName),
      domain: isAction ? 'action' : (schemaDomain(schemaName) ?? 'glossary'),
      nature,
      ...(kindMarker ? { classKind: kindMarker } : {})
    },
    tone: entityTone(schemaName, entity),
    ...(pattern ? { parent: { label: 'Pattern of', ref: baseRef } } : {}),
    ...(tier ? { tier } : {}),
    ...(techLevel != null ? { techLevel } : {}),
    ...(cost ? { cost } : {}),
    ...(facets.actionType ? { actionType: facets.actionType } : {}),
    ...(facets.mechActionType ? { mechActionType: facets.mechActionType } : {}),
    facts,
    bookStats: isAction ? [] : bookStats(entity, { schemaName, techLevel }),
    traits: facets.traits,
    ...(lead ? { lead } : {}),
    prose: pattern
      ? (pattern.content ?? [])
      : instance?.selections || hostTechLevel !== undefined
        ? copyProse(ownContent, choices, instance?.selections ?? {}, effTechLevel)
        : ownContent,
    ...(folded ? { folded: entityRef(folded) } : {}),
    actions: others.map(a => entityRef(a)),
    abilities: (getChassisAbilities(entity) ?? []).map(a => entityRef(a)),
    children,
    ...(links.length > 0 ? { links } : {}),
    ...(maxAbilities !== undefined && kindMarker
      ? {
          classPath: {
            maxAbilities,
            advancesInto: classAdvancement(entity).map(c => entityRef(c, baseRef.id))
          }
        }
      : {}),
    ...(table ? { table } : {}),
    art,
    cite: entityCite(entity, pattern),
    ...(userMade ? { userMade } : {})
  }
}
