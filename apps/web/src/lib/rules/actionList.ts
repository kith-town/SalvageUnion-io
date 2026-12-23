/**
 * actionList — every action a unit has, as the rows Play's board and a Live
 * Sheet's Actions list draw (R65): a mech's chassis ability, systems and
 * modules (`buildMechActions`), a pilot's abilities and equipment
 * (`buildPilotActions`) and each companion's own (`buildCompanionActions`).
 * Pure: it reads the records and the reference, and writes nothing. What an
 * activation spends is `actionPatches.ts`'s; what a row prints is
 * `actionRow.ts`'s.
 *
 * A made choice reads as made (R60): an item's action that carries choices
 * takes the owner's picks (`mech.itemChoices`, `pilot.equipmentChoices`), and
 * a picked variant's own actions follow it as rows of their own.
 */

import { copyKeys, slugOfCopy } from 'game-domain/itemCopies'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { Mech } from 'game-domain/schemas/mech'
import type { PartnerInstance } from 'game-domain/schemas/partner'
import type { Pilot } from 'game-domain/schemas/pilot'
import type {
  ChoiceSelections,
  RefAbility,
  RefMetaAction,
  RefMetaEntity,
  RefObjectChoice
} from 'salvageunion-reference'
import {
  droneOwnLoadout,
  getEntitySlug,
  nameToSlug,
  resultForTable,
  SalvageUnionReference,
  toEntityModel
} from 'salvageunion-reference'
import { AREA_SALVAGE_TABLE, resolveChassisRef } from 'salvageunion-reference/rules'
import { actionEffect } from './actionEffect'
import { copiesOf, copyCondition } from './equipmentCopies'
import type { MechItemEconomy } from './mechItems'
import { actionEconomy, resolveModule, resolveSystem } from './mechItems'
import { isPartnerEquipment } from './partnerGrants'
import { resolvePartnerStatBlock } from './partnerStats'
import { carriedEquipment, resolveEquipment } from './pilotInventory'

type PlayActionKind = 'chassis' | 'system' | 'module' | 'ability' | 'equipment'
/** Compact source stamp shown on each action card. */
type PlayActionStamp = 'CHS' | 'SYS' | 'MOD' | 'ABL' | 'EQP'
/** Which resource one activation of this action spends. */
export type PlayActionCurrency = 'EP' | 'AP'

/**
 * A single activatable action. Play's Actions list shows EVERY action of a
 * multi-action system/module/ability as its own card (not just the primary),
 * so `economy` is PER ACTION (not the item-wide `itemEconomy`). For pilot
 * (on-foot) actions the `economy.epCost` holds the AP cost and `currency` is
 * 'AP' — the field name is mech-legacy; read it as "primary activation cost".
 */
export type PlayAction = {
  /** Stable list key (owner + action). */
  key: string
  /** Display name of the action. */
  name: string
  kind: PlayActionKind
  stamp: PlayActionStamp
  currency: PlayActionCurrency
  /** The owning item / ability / chassis display name (the source label). */
  ownerName: string
  /** The installed item / ability / equipment slug; the chassis ref for chassis. */
  slug: string
  /**
   * An installed System or Module's own key in its carrier's Uses and
   * conditions (`copyKeys`): the slug, but for a second copy of one part.
   */
  itemKey?: string
  /** What one activation costs / produces (per action). */
  economy: MechItemEconomy
  /** The action itself, for the reference card + range/damage/traits meta. */
  action: RefMetaAction
  /** Live condition of the owning item ('intact' for chassis/pilot abilities). */
  condition: ItemCondition
  /**
   * A carried item's choices and the player's picks on them (a Custom Sniper
   * Rifle's Weapon Type and Modifications), which change its action's Range,
   * Damage and traits. Absent for an item with no choices.
   */
  choices?: { from: RefObjectChoice[]; selections: ChoiceSelections }
  /**
   * The companion whose action this is (a pilot's Mecha Companion, a
   * chassis's drone). Its EP, Heat and Uses are the companion's own, on its
   * host's record, and it never Pushes.
   */
  companion?: PlayActionCompanion
  /** The item whose picked option this row is (an Automated Weapon Turret's chosen Turret Model). */
  variantOf?: string
  /** One every pilot has (Core Book p.248-249), listed in its own closed group (`EVERYDAY_ABILITIES`). */
  everyday?: true
}

/** Whose action a companion's row is. */
export type PlayActionCompanion = {
  id: string
  /** Its own name ("Rivet"), else its stat block's. */
  name: string
  host: { kind: 'pilot' | 'mech'; id: string }
  /** Its Mini's tone in the Units column, which its rows wear. */
  tone: string
}

function entityActions(entity: RefMetaEntity): RefMetaAction[] {
  return SalvageUnionReference.resolveActions(entity) ?? []
}

/**
 * Non-rendering `hidden` actions are book-keeping only — never deck cards. An
 * item with several actions may head them with a record that only describes it
 * (the Riveting Gun, beside its three repairs): nothing to use, so no card.
 */
function deckActions(entity: RefMetaEntity): RefMetaAction[] {
  const shown = entityActions(entity).filter(a => !a.hidden)
  return shown.length > 1 ? shown.filter(a => !onlyDescribes(a)) : shown
}

/** Whether an action is a description alone: no cost, trait, damage, table, choice or effect. */
function onlyDescribes(action: RefMetaAction): boolean {
  return (
    action.activationCost === undefined &&
    action.damage === undefined &&
    action.tableName === undefined &&
    (action.traits ?? []).length === 0 &&
    (action.choices ?? []).length === 0 &&
    actionEffect(action).length === 0
  )
}

/**
 * The boarded mech's activatable actions, flat — every action of the chassis,
 * each installed System, and each installed Module surfaces as its own
 * `PlayAction`. Filtering is a UI concern (Play's Actions list,
 * `playActions.model.ts`), kept out of this pure builder.
 */
export function buildMechActions(mech: Mech): PlayAction[] {
  const out: PlayAction[] = []

  const chassis = resolveChassisRef(mech.chassisRef)
  if (chassis) {
    const chassisName = chassis.name ?? mech.chassisRef
    deckActions(chassis).forEach((action, i) => {
      out.push({
        key: `chassis:${action.id ?? i}`,
        name: action.name,
        kind: 'chassis',
        stamp: 'CHS',
        currency: 'EP',
        ownerName: chassisName,
        slug: mech.chassisRef,
        economy: actionEconomy(action),
        action,
        condition: 'intact'
      })
    })
  }

  out.push(
    ...itemActions({
      choices: mech.itemChoices,
      systems: mech.systems ?? [],
      modules: mech.modules ?? [],
      systemConditions: mech.systemConditions,
      moduleConditions: mech.moduleConditions,
      keyOf: (kind, slug) => `${kind}:${slug}`
    })
  )

  return out
}

/**
 * Every action of a set of installed Systems and Modules, a mech's or a companion's. An action that carries
 * choices (an Automated Weapon Turret's Turret Model) takes the owner's
 * picks, and a picked variant's own actions follow it as rows of their own
 * (R60: a made choice reads as made).
 */
function itemActions(args: {
  /** The owner's picks on its installed items (`mech.itemChoices`), by item slug. */
  choices: Record<string, ChoiceSelections> | undefined
  systems: readonly string[]
  modules: readonly string[]
  systemConditions: Record<string, ItemCondition> | undefined
  moduleConditions: Record<string, ItemCondition> | undefined
  keyOf: (kind: 'system' | 'module', itemKey: string) => string
  companion?: PlayActionCompanion
}): PlayAction[] {
  const out: PlayAction[] = []
  const build = (slugs: readonly string[], kind: 'system' | 'module') => {
    const conditions = kind === 'system' ? args.systemConditions : args.moduleConditions
    // An item installed twice lists its actions twice, each copy by its own
    // condition and Uses, and each row under a key of its own.
    for (const itemKey of copyKeys(slugs)) {
      const slug = slugOfCopy(itemKey)
      const owner = args.keyOf(kind, itemKey)
      const item = kind === 'system' ? resolveSystem(slug) : resolveModule(slug)
      if (!item) continue
      const condition = conditions?.[itemKey] ?? 'intact'
      const base = {
        kind,
        stamp: kind === 'system' ? 'SYS' : 'MOD',
        currency: 'EP',
        ownerName: item.name,
        slug,
        itemKey,
        condition,
        ...(args.companion ? { companion: args.companion } : {})
      } as const
      deckActions(item).forEach((action, i) => {
        const from = action.choices ?? []
        const selections = from.length > 0 ? args.choices?.[slug] : undefined
        out.push({
          ...base,
          key: `${owner}:${action.id ?? i}`,
          name: action.name,
          economy: actionEconomy(action),
          action,
          ...(from.length > 0 ? { choices: { from, selections: selections ?? {} } } : {})
        })
        for (const variant of pickedVariantActions(from, selections ?? {})) {
          out.push({
            ...base,
            key: `${owner}:${action.id ?? i}:${variant.id ?? variant.name}`,
            name: variant.name,
            economy: actionEconomy(variant),
            action: variant,
            variantOf: item.name
          })
        }
      })
    }
  }
  build(args.systems, 'system')
  build(args.modules, 'module')
  return out
}

/** The actions of the variants picked on a `systemVariant` choice (a Turret Model). */
function pickedVariantActions(
  choices: readonly RefObjectChoice[],
  selections: ChoiceSelections
): RefMetaAction[] {
  return choices.flatMap(choice => {
    if (choice.source?.kind !== 'systemVariant') return []
    const picked = selections[choice.id] ?? []
    return choice.source.options
      .filter(option => option.name !== undefined && picked.includes(option.name))
      .flatMap(option =>
        (option.actions ?? []).flatMap(name => {
          const action = SalvageUnionReference.Actions.getByName(name)
          return action && !action.hidden ? [action] : []
        })
      )
  })
}

/**
 * A companion's actions. A companion "uses the same rules as Mechs" and acts
 * on its own turn, so every action of its
 * stat block (a drone's own abilities and loadout) and of each System and
 * Module installed on it is a row, on the companion's own EP, Heat and Uses.
 * The row that only says how the companion is built (the Mecha Companion
 * ability's own text) is not an action and is left out.
 */
function buildPartnerActions(
  partner: PartnerInstance,
  host: { kind: 'pilot' | 'mech'; id: string }
): PlayAction[] {
  const statBlock = resolvePartnerStatBlock(partner)
  if (!statBlock) return []
  const companion: PlayActionCompanion = {
    id: partner.id,
    name: partner.name?.trim() || statBlock.name,
    host,
    tone: toEntityModel(statBlock).tone
  }
  const own: PlayAction[] = deckActions(statBlock)
    .filter(action => action.actionType !== undefined && action.name !== statBlock.name)
    .map((action, i) => ({
      key: `partner:${partner.id}:own:${action.id ?? i}`,
      name: action.name,
      kind: 'chassis',
      stamp: 'CHS',
      currency: 'EP',
      ownerName: statBlock.name,
      slug: partner.hostRef,
      economy: actionEconomy(action),
      action,
      condition: 'intact',
      companion
    }))
  const printed = droneOwnLoadout(statBlock)
  // A drone's integrated hardware is seeded into its own lists when granted
  // (`partnerGrants`), so a printed item already there is not dealt twice.
  const slugs = (
    entities: readonly Parameters<typeof getEntitySlug>[0][],
    installed: readonly string[]
  ) => entities.map(e => getEntitySlug(e)).filter(slug => !installed.includes(slug))
  return [
    ...own,
    ...itemActions({
      // A companion's record keeps no picks: its installed items read unpicked.
      choices: undefined,
      systems: [...slugs(printed.systems, partner.systems), ...partner.systems],
      modules: [...slugs(printed.modules, partner.modules), ...partner.modules],
      systemConditions: partner.systemConditions,
      moduleConditions: partner.moduleConditions,
      keyOf: (kind, slug) => `partner:${partner.id}:${kind}:${slug}`,
      companion
    })
  ]
}

/** Every companion of a host, each one's actions. */
export function buildCompanionActions(
  host: { kind: 'pilot' | 'mech'; id: string },
  partners: readonly PartnerInstance[] | undefined
): PlayAction[] {
  return (partners ?? []).flatMap(partner => buildPartnerActions(partner, host))
}

/** Whether an action's printed record is a mech's, paid in EP. */
function mechSourced(action: RefMetaAction): boolean {
  return (
    action.actionSource === 'systems' ||
    action.actionSource === 'modules' ||
    action.actionSource === 'chassis'
  )
}

/** Resolve a pilot ability slug against the reference ORM. */
function resolveAbilityBySlug(slug: string): RefAbility | null {
  return SalvageUnionReference.Abilities.getBySlug(slug) ?? null
}

/**
 * The Generic abilities Play's deck deals every pilot, stored or not: "All
 * Pilots have the following Abilities" (Core Book p.248), so the record never
 * holds them (`pilotSheet.model`'s Generic tree). Area Salvage, which Play
 * resolves end to end, is listed with the pilot's own; the `EVERYDAY_ABILITIES`
 * keep a closed group of their own. Mount and Craft are Downtime's work
 * (Craft · Trade) and the sheet's.
 */
const EVERYDAY_ABILITIES: readonly string[] = [
  'mech-salvage',
  'scrap',
  'repair',
  'patch-up',
  'load'
]
const INTRINSIC_ABILITIES: readonly string[] = ['area-salvage', ...EVERYDAY_ABILITIES]

/** Whether an action is an Area Salvage, which rolls its own table (p.248) and pays out Scrap. */
export function isAreaSalvage(action: RefMetaAction): boolean {
  return action.tableName === AREA_SALVAGE_TABLE
}

/** Tables rolled only once the attack has hit: the attack itself is the Core Mechanic's. */
const ON_A_HIT: readonly string[] = ['blinding-blue-laser-rifle', 'morph-scythes']

/**
 * The table an action rolls on in place of the Core Mechanic (an Escape Hatch,
 * a hacking Module, a Mechapult), or null when it rolls the Core Mechanic. A
 * table that prints only some of its rows (a Bio-Talon's 20) or is rolled once
 * a target is hit (`ON_A_HIT`) adds to an attack's own roll and replaces
 * nothing. An action of no type (a Prawn Sifter) prints the table some other
 * roll reads, never one of its own.
 */
export function ownRollTable(action: RefMetaAction): string | null {
  if (action.tableName === undefined || ON_A_HIT.includes(nameToSlug(action.name))) return null
  if (action.actionType === undefined || action.actionType === 'Passive') return null
  const table = SalvageUnionReference.RollTables.getByName(action.tableName)?.table
  for (let die = 1; die <= 20; die++) if (!resultForTable(table, die).success) return null
  return action.tableName
}

/** The table an attack rolls on once it has hit (`ON_A_HIT`); null for every other action. */
export function onAHitTable(action: RefMetaAction): string | null {
  return ON_A_HIT.includes(nameToSlug(action.name)) ? (action.tableName ?? null) : null
}

/** An everyday action that rolls nothing (Repair, Load): its row states the rule, with nothing to press. */
export function isReadOnlyAction(action: PlayAction): boolean {
  return action.everyday === true && !actionRolls(action.action)
}

/**
 * Whether an action rolls (r8 A6): an attack (it deals damage), one with its
 * own table (Area Salvage), or one whose text says to roll. An item whose
 * action does not (a First Aid Kit's heal) is used, never rolled: Play draws
 * it no Core Mechanic table.
 */
export function actionRolls(action: RefMetaAction): boolean {
  if (action.damage !== undefined || action.tableName !== undefined) return true
  return (action.content ?? []).some(
    block => typeof block.value === 'string' && /\broll/i.test(block.value)
  )
}

/**
 * The on-foot pilot's activatable actions, flat — every action of each selected
 * ability, the intrinsic Generic ones, and each carried equipment item. Mirrors
 * `buildMechActions` but on the AP economy (pilots have no Heat/EP):
 * `economy.epCost` carries the AP cost and `currency` is 'AP'.
 *
 * `aboard` a mech, the abilities every pilot has read as the mech does them
 * ("Short Action (Mech) // Long Action (Pilot)", Core Book p.248-249).
 */
export function buildPilotActions(
  pilot: Pilot,
  { aboard = false }: { aboard?: boolean } = {}
): PlayAction[] {
  const out: PlayAction[] = []
  const owned = pilot.abilities ?? []
  const carried = carriedEquipment(pilot).flatMap(slug => {
    const equip = resolveEquipment(slug)
    return equip ? [{ slug, equip }] : []
  })
  // An action a carried item states is that item's line: an ability that grants
  // the item (Custom Sniper Rifle) does not deal it a second time.
  const carriedActionIds = new Set(
    carried.flatMap(({ equip }) => deckActions(equip).flatMap(a => (a.id ? [a.id] : [])))
  )

  for (const slug of [...owned, ...INTRINSIC_ABILITIES.filter(s => !owned.includes(s))]) {
    const ability = resolveAbilityBySlug(slug)
    if (!ability) continue
    // An ability that grants a companion prints how the companion is built,
    // not an action; the companion's own rows stand for it.
    const grantsCompanion = (ability.grants ?? []).some(
      grant =>
        grant.schema === 'equipment' &&
        isPartnerEquipment(
          getEntitySlug(SalvageUnionReference.Equipment.getByName(grant.name) ?? ability)
        )
    )
    deckActions(ability).forEach((printed, i) => {
      if (printed.id && carriedActionIds.has(printed.id)) return
      if (grantsCompanion && printed.actionType === undefined) return
      const action = aboard ? asTheMechDoes(ability, printed) : printed
      out.push({
        key: `ability:${slug}:${action.id ?? i}`,
        name: action.name,
        kind: 'ability',
        stamp: 'ABL',
        currency: 'AP',
        ownerName: ability.name,
        slug,
        economy: actionEconomy(action),
        action,
        condition: 'intact',
        ...(EVERYDAY_ABILITIES.includes(slug) ? { everyday: true as const } : {})
      })
    })
  }

  const copies = copiesOf(carried.map(({ slug }) => slug))
  for (const [at, { slug, equip }] of carried.entries()) {
    // Each copy its own condition (r6 E16), and its own keys.
    const { copy = 1, count = 1 } = copies[at] ?? {}
    const condition = copyCondition(pilot.equipmentConditions, slug, copy, count)
    const copyTag = copy > 1 ? `#${copy}` : ''
    const itemChoices = equip.choices ?? []
    const choices =
      itemChoices.length > 0
        ? { from: itemChoices, selections: pilot.equipmentChoices?.[slug] ?? {} }
        : undefined
    deckActions(equip).forEach((printed, i) => {
      // A pilot pays in AP: an action the book shares with a mech System (the
      // Riveting Gun's repairs, Core Book p.80) reads its cost as the pilot's.
      const action = mechSourced(printed)
        ? { ...printed, actionSource: 'equipment' as const }
        : printed
      out.push({
        key: `equipment:${slug}${copyTag}:${action.id ?? i}`,
        name: action.name,
        kind: 'equipment',
        stamp: 'EQP',
        currency: 'AP',
        ownerName: equip.name,
        slug,
        economy: actionEconomy(action),
        action,
        condition,
        // Only its self-action (named as the item) is the item the choices change.
        ...(choices && action.name === equip.name ? { choices } : {})
      })
    })
  }

  return out
}

/** An ability's action from the cockpit: the mech's action type, its cost read in EP. */
function asTheMechDoes(ability: RefAbility, action: RefMetaAction): RefMetaAction {
  if (ability.mechActionType === undefined) return action
  return { ...action, actionType: ability.mechActionType, actionSource: 'systems' }
}

/**
 * The book entry an action comes from (the ability, the item, the chassis):
 * what its row names, Peeks and opens, since an action has no page of its own.
 * None where it no longer resolves.
 */
export function actionSource(pa: Pick<PlayAction, 'kind' | 'slug'>): RefMetaEntity | undefined {
  const found =
    pa.kind === 'chassis'
      ? resolveChassisRef(pa.slug)
      : pa.kind === 'system'
        ? resolveSystem(pa.slug)
        : pa.kind === 'module'
          ? resolveModule(pa.slug)
          : pa.kind === 'ability'
            ? resolveAbilityBySlug(pa.slug)
            : resolveEquipment(pa.slug)
  return found ?? undefined
}

/** Whether its item works: Damaged or Destroyed, none does until repaired (Core Book p.219). */
export function itemWorks(action: PlayAction): boolean {
  return action.condition === 'intact'
}
