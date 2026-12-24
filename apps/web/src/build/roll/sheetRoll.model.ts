/**
 * What a sheet's Roll offers and what each roll spends: the pure half of the
 * three steps (`SheetRoll`). An action's economy, its Heat gate, its table
 * and its Push come from `lib/rules` and `play/deckActivation.model`.
 */

import { resolveEffectiveCrawlerLevel } from 'game-domain/crawlerLevel'
import { mechHasCondition } from 'game-domain/rules/crewStatus'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { RefMetaAction } from 'salvageunion-reference'
import {
  nameToSlug,
  resultForTable,
  SalvageUnionReference,
  toEntityModel
} from 'salvageunion-reference'
import {
  crawlerMaxSP,
  damageTableName,
  mechMaxEP,
  mechMaxHeat,
  overloadTableOf,
  pilotMaxAP,
  resolveChassisRef,
  resolveGauge,
  resolvePool,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import { myPerson } from '../../lib/auth/session'
import { resolveCrawlerBay } from '../../lib/crawlerRefs'
import { actionEffect } from '../../lib/rules/actionEffect'
import type { PlayAction } from '../../lib/rules/actionList'
import {
  buildCompanionActions,
  buildMechActions,
  buildPilotActions,
  itemWorks,
  onAHitTable,
  ownRollTable
} from '../../lib/rules/actionList'
import {
  activationHeatGate,
  economyUnderScene,
  hasVariableHot
} from '../../lib/rules/actionPatches'
import { moddedChassisAbility } from '../../lib/rules/chassisModder'
import { bayGate } from '../../lib/rules/crawlerEconomy'
import { resolveCrawlerSystem } from '../../lib/rules/crawlerItems'
import { actionEconomy } from '../../lib/rules/mechItems'
import { TRADING_BAY_TABLE, tradingTable } from '../../lib/rules/tradingBay'
import { buildRollCopy } from '../../messages/build-roll'
import type { ActivationUnits } from '../../play/deckActivation.model'
import { actionUsesLeft, companionNow } from '../../play/deckActivation.model'
import { CORE_MECHANIC_TABLE, CRITICAL_INJURY_TABLE } from '../../play/tables.model'
import { isDown, mechCanAct } from '../../play/zeroVital.model'
import { isOwn } from '../../replica/replica'
import type { UnitsState } from '../../replica/units'
import { stated } from '../dash/itemFact.model'

/** The sheet's own unit, with who it is linked to: a Mech's crawler is the one it is docked in. */
export type RollUnit =
  | { kind: 'pilot'; pilot: Pilot; crawler: Crawler | null }
  | {
      kind: 'mech'
      mech: Mech
      pilot: Pilot | null
      pilotIsTheirs: boolean
      crawler: Crawler | null
    }
  | { kind: 'crawler'; crawler: Crawler }

/** The shown unit and who it is linked to, as its Roll needs them. */
export function rollUnitOf(
  shown:
    | { kind: 'pilot'; entity: Pilot }
    | { kind: 'mech'; entity: Mech }
    | { kind: 'crawler'; entity: Crawler },
  linked: { pilot: Pilot | null; crawler: Crawler | null },
  /** Whether this session holds a unit: a Push may hurt the pilot, where they are the viewer's own. */
  holds: (type: 'pilot', id: string) => boolean
): RollUnit {
  if (shown.kind === 'crawler') return { kind: 'crawler', crawler: shown.entity }
  if (shown.kind === 'pilot') return { kind: 'pilot', pilot: shown.entity, crawler: linked.crawler }
  const { pilot, crawler } = linked
  // This tab holds a crewmate's pilot too, which only they write.
  const pilotIsTheirs =
    pilot !== null && holds('pilot', pilot.id) && isOwn('pilot', pilot.id, myPerson())
  return { kind: 'mech', mech: shown.entity, pilot, pilotIsTheirs, crawler }
}

/** The crawler a Mech's pilot crews, which sets their maxima: not always the one the Mech is docked in. */
export function crewedBy(store: UnitsState, pilot: Pilot | null): Crawler | null {
  const link = store.softLinks.find(
    ({ type, from }) => type === 'pilot-to-crawler' && from.id === pilot?.id
  )
  return link ? store.get('crawler', link.to.id) : null
}

/** A crawler's bay whose table is rolled on (the Trading Bay's). */
type BayTable = { name: string; table: string }

export type RollChoices = {
  /** The table a unit at 0 rolls on: offered first while it stands at 0. */
  due: string | null
  attacks: PlayAction[]
  uses: PlayAction[]
  bays: BayTable[]
}

/** Whether an action's X is Heat, which its damage is told by (the Siege Ram's Heat Spike). */
export const heatIsCost = (action: RefMetaAction): boolean =>
  action.activationCost === 'X' &&
  (action.traits ?? []).some(trait => /^heat spike$/i.test(trait.type))

/** Whether an action attacks: it deals damage, printed as its own or in its text (a Custom Sniper Rifle's). */
export const attacks = ({ action }: PlayAction): boolean =>
  action.damage !== undefined ||
  heatIsCost(action) ||
  stated(toEntityModel(action), 'damage') !== ''

/** The player's own roll, as the book tells it; not a target's, a re-roll or one taken as made. */
const OWN_ROLL = [
  /\battack roll\b|\broll to hit\b|\byou roll\b/i,
  // A line that sets out the roll ("Roll a d20 for each"); "Roll on the X Table" is that table's.
  /(?:^|[.!?]\s+|\band )roll (?:a|the|each)\b/i,
  // An attack told by what its hit does, or by the weapons it is made with.
  /(?:^|[.!?]\s+)on (?:a successful )?hit\b|\bis hit with (?:this|the)\b|\btarget hit\b/i,
  /\battack with (?:all|any number)\b|(?:^|[.!?]\s+|\bactivated, )make an? (?:\w+ )?attack\b/i,
  /\bmake (?:and resolve )?each attack separately\b/i
]

/** Attacks made with another item, on its own table (Load 'er up! and the Mechapult). */
const ANOTHERS_ATTACK = /\battack twice with\b/i

/** An attack that hits whatever it is aimed at (a Needle Missile Pod): there is no die to roll. */
const ALWAYS_HITS = /\bautomatically hits(?: and\b|\.|$)/i

/** One roll for each target or weapon, not one for them all (a Worm's targets share its roll). */
const ONE_EACH =
  /\b(?:separate roll|roll a d20) for each\b|\beach attack separately\b|\beach weapon must select a different target\b/i

/** What an action says at the table: a note for setup or upkeep is not part of using it. */
const said = (action: RefMetaAction): string[] =>
  actionEffect(action).flatMap(({ value }) => (typeof value === 'string' ? value : []))

/** Whether an action's table or its text has its player roll. */
const tellsToRoll = (action: RefMetaAction): boolean =>
  action.tableName !== undefined ||
  said(action).some(text => !ANOTHERS_ATTACK.test(text) && OWN_ROLL.some(tells => tells.test(text)))

/**
 * An action a player rolls: it attacks, or its text or its table says to. A
 * Passive is never used, nor is one of no type that deals no damage: it only
 * speaks of another roll (a Chimerium Harvester), or some other roll reads its
 * table (a Prawn Sifter), which keeps its Roll in the item's row.
 */
export const rolled = (action: PlayAction): boolean =>
  !said(action.action).some(text => ALWAYS_HITS.test(text)) &&
  (attacks(action) ||
    (action.action.actionType !== undefined &&
      action.action.actionType !== 'Passive' &&
      tellsToRoll(action.action)))

/**
 * An action the player uses and pays for with nothing to roll: a First Aid Kit,
 * a repair. A Passive is never used, and one of no type spends only what it
 * prints as its cost or its Uses. One paid in "SP or HP" is left to the player.
 */
const spends = (action: PlayAction): boolean => {
  const { actionType, activationCurrency } = action.action
  if (actionType === 'Passive' || activationCurrency === 'SP or HP') return false
  const { epCost, maxUses, heat } = action.economy
  if (epCost > 0 || maxUses > 0 || asks(action).cost) return true
  return actionType !== undefined && heat > 0
}

/** A printed action as a crawler makes it: with no EP and no Heat of its own, it pays neither. */
const free = ({ activationCost: _, ...action }: RefMetaAction): RefMetaAction => ({
  ...action,
  traits: (action.traits ?? []).filter(trait => trait.type !== 'Hot')
})

/** The weapons a crawler has mounted, one picked on the Armament Bay's own choice (kept by name) too. */
function mounted(crawler: Crawler): Set<string> {
  const picked = Object.values(crawler.bayChoices?.['armament-bay'] ?? {}).flat()
  return new Set([...crawler.systems, ...picked.map(nameToSlug)])
}

/** A crawler's mounted weapons, as actions that cost the crawler nothing. */
function crawlerActions(crawler: Crawler): PlayAction[] {
  const condition = bayGate(crawler, 'armament-bay').damaged ? 'damaged' : 'intact'
  return [...mounted(crawler)].flatMap(slug => {
    const system = resolveCrawlerSystem(slug)
    if (!system) return []
    const actions: RefMetaAction[] = SalvageUnionReference.resolveActions(system) ?? []
    return actions
      .filter(action => !action.hidden)
      .map((action, index) => ({
        key: `crawler:${slug}:${action.id ?? index}`,
        name: action.name,
        kind: 'system' as const,
        stamp: 'SYS' as const,
        currency: 'EP' as const,
        ownerName: system.name,
        slug,
        economy: { epCost: 0, heat: 0, maxUses: 0 },
        action: free(action),
        condition
      }))
  })
}

/** One line for the copies of a pilot's item, which share their Uses: a mech's parts each have a key. */
function oneOfEach(actions: PlayAction[]): PlayAction[] {
  const seen = new Set<string>()
  return actions.filter(action => {
    if (action.kind !== 'equipment' || action.companion) return true
    const item = `${action.slug}:${action.name}`
    return !seen.has(item) && seen.add(item)
  })
}

/** The Chassis Ability a Chassis Modder added, as the chassis's own are. */
function moddedAction(mech: Mech, pilot: Pilot | null): PlayAction[] {
  const action = moddedChassisAbility(mech, pilot?.abilities)
  if (!action) return []
  return [
    {
      key: `chassis:modded:${action.id ?? action.name}`,
      name: action.name,
      kind: 'chassis',
      stamp: 'CHS',
      currency: 'EP',
      ownerName: resolveChassisRef(mech.chassisRef)?.name ?? action.name,
      slug: mech.chassisRef,
      economy: actionEconomy(action),
      action,
      condition: 'intact'
    }
  ]
}

/** Every action the unit has, its companions' too. */
function unitActions(unit: RollUnit): PlayAction[] {
  if (unit.kind === 'crawler') return crawlerActions(unit.crawler)
  if (unit.kind === 'mech')
    return [
      ...buildMechActions(unit.mech),
      ...moddedAction(unit.mech, unit.pilot),
      ...buildCompanionActions({ kind: 'mech', id: unit.mech.id }, unit.mech.partners)
    ]
  return [
    ...buildPilotActions(unit.pilot),
    ...buildCompanionActions({ kind: 'pilot', id: unit.pilot.id }, unit.pilot.partners)
  ]
}

const ALTERNATE_DAMAGE = /\b(?:alternate|instead of the) Critical Damage Table\b/i

/** The table a unit rolls on at 0 HP or SP. */
export function zeroTable(unit: RollUnit): string {
  if (unit.kind === 'pilot') return CRITICAL_INJURY_TABLE
  if (unit.kind === 'mech') {
    // A Reinforced Chassis and a Meld Regenerator each roll on a table of their own for it.
    const own = unitActions(unit).find(
      action =>
        !action.companion &&
        itemWorks(action) &&
        said(action.action).some(text => ALTERNATE_DAMAGE.test(text))
    )?.action.tableName
    return own ?? damageTableName(overloadTableOf(resolveChassisRef(unit.mech.chassisRef)))
  }
  return buildRollCopy('crawlerDamage')
}

/** Whether a unit stands at 0 HP or SP. */
const atZero = (unit: RollUnit): boolean =>
  unit.kind === 'pilot'
    ? isDown(unit.pilot.currentHP)
    : unit.kind === 'mech'
      ? isDown(unit.mech.currentSP)
      : resolvePool(unit.crawler.currentSP, crawlerMaxSP(unit.crawler)) <= 0

/** The table a bay rolls on: a Trade Caravan's Trading Bay has its type's own. */
export const bayTable = (
  bay: { tableName?: string | undefined } | null | undefined,
  type: string | undefined
): string | undefined =>
  bay?.tableName === TRADING_BAY_TABLE ? tradingTable(type) : bay?.tableName

/** What step one lists. */
export function rollChoices(unit: RollUnit): RollChoices {
  const actions = oneOfEach(
    unitActions(unit).filter(action => itemWorks(action) && (rolled(action) || spends(action)))
  )
  const bays =
    unit.kind === 'crawler'
      ? (unit.crawler.crawlerBays ?? []).flatMap(entry => {
          const bay = resolveCrawlerBay(entry.bayRef)
          const table = bayTable(bay, unit.crawler.type)
          return bay && table !== undefined && entry.condition !== 'damaged'
            ? [{ name: bay.name, table }]
            : []
        })
      : []
  return {
    due: atZero(unit) ? zeroTable(unit) : null,
    attacks: actions.filter(attacks),
    uses: actions.filter(action => !attacks(action)),
    bays
  }
}

/** The core tables rolled by name, but the Core Mechanic, which the plain d20 is. */
export function otherTables(): string[] {
  if (!SalvageUnionReference.isLoaded('roll-tables')) return []
  return SalvageUnionReference.RollTables.all()
    .filter(table => table.indexable === true && table.name !== CORE_MECHANIC_TABLE)
    .map(table => table.name)
}

/** The table an action rolls on: its own, or the Core Mechanic. */
export const tableOf = (action: PlayAction): string =>
  ownRollTable(action.action) ?? CORE_MECHANIC_TABLE

/** What the player answers before an action whose Heat or cost is printed as X. */
export type RollPicks = { heat: number; cost: number }

/** The dice a weapon's Hot is printed as ("1d20"), which the player rolls: undefined where it is a number or X. */
export function rolledHot(action: RefMetaAction): string | undefined {
  const amount = action.traits?.find(trait => trait.type === 'Hot')?.amount
  return typeof amount === 'string' && /\d*d\d+/i.test(amount) ? amount : undefined
}

/** What each target or weapon adds to a cost that says so: "costs 2 EP for each Mech". */
const COST_EACH = /\bcosts (\d+) [AE]P (?:for each|per)\b/i

const costEach = (action: RefMetaAction): number | null => {
  const [each] = said(action).flatMap(text => COST_EACH.exec(text)?.[1] ?? [])
  return each === undefined ? null : Number(each)
}

/** The least an action can be paid for: its X goes up by the same. */
export const leastOf = ({ action }: PlayAction): RollPicks => ({
  heat: 1,
  cost: costEach(action) ?? 1
})

/**
 * Which of the two an action asks. One whose cost and Heat are the same X (the
 * Alpha Strike Module's weapons fired) asks its cost, and makes Heat by it.
 */
export function asks({ action }: PlayAction): Record<keyof RollPicks, boolean> {
  const cost =
    (action.activationCost === 'X' && !heatIsCost(action)) ||
    (action.activationCost === undefined && costEach(action) !== null)
  const heat = hasVariableHot(action) || rolledHot(action) !== undefined || heatIsCost(action)
  return { cost, heat: heat && !(cost && hasVariableHot(action)) }
}

/** The most targets an action's text allows ("up to 4 target Mechs"); undefined where it sets none. */
function upTo(action: RefMetaAction): number | undefined {
  const [most] = said(action).flatMap(text => /\bup to (\d+)\b/i.exec(text)?.[1] ?? [])
  return most === undefined ? undefined : Number(most)
}

/** The most an action's cost comes to, where it is so much a target for so many. */
export function mostCost({ action }: PlayAction): number | undefined {
  const [each, targets] = [costEach(action), upTo(action)]
  return each === null || targets === undefined ? undefined : each * targets
}

/**
 * The rolls one payment still has after its first: a Multi-attack's others, or,
 * where each target or weapon is rolled for, one for each its cost, its Heat or
 * its text counts; as many as the player attacks with where nothing does. An
 * Ally it lets attack rolls for themselves.
 */
export function rollsLeft(action: PlayAction, picks: RollPicks): number {
  const many = toEntityModel(action.action).traits.find(({ name }) => /^multi-attack$/i.test(name))
  if (many?.param !== undefined) return Number(many.param) - 1
  const texts = said(action.action)
  if (!texts.some(text => ONE_EACH.test(text))) return 0
  if (texts.some(text => /\ball(?:y|ies|ied)\b/i.test(text))) return 0
  const asked = asks(action)
  if (asked.cost) return Math.floor(picks.cost / leastOf(action).cost) - 1
  return (asked.heat ? picks.heat : (upTo(action.action) ?? Number.POSITIVE_INFINITY)) - 1
}

/** The table that adds to an attack's own 20 (a Bio-Talon's): it prints that row alone. */
export function atTwentyTable({ tableName }: RefMetaAction): string | null {
  if (tableName === undefined) return null
  const table = SalvageUnionReference.RollTables.getByName(tableName)?.table
  const only = resultForTable(table, 20).success && !resultForTable(table, 19).success
  return only ? tableName : null
}

/** What one roll of an action spends, with the player's picks for its X, its Heat at the Scene's scale. */
export function rollEconomy(
  action: PlayAction,
  picks: RollPicks,
  heatScale: number
): PlayAction['economy'] {
  const { cost, heat } = asks(action)
  const made = heat ? picks.heat : cost && hasVariableHot(action.action) ? picks.cost : null
  const economy = economyUnderScene(
    made === null ? action.economy : { ...action.economy, heat: made },
    heatScale
  )
  return cost ? { ...economy, epCost: picks.cost } : economy
}

/** What one roll of an action spends, in words, and why it cannot be paid. */
export type RollCost = {
  /** "2 EP", "+1 Heat", "1 use". */
  parts: string[]
  /** The Heat among them. */
  heat: number
  /** What is left after, where one number is spent. */
  left: number | null
  refused: string | null
  /** That its pilot or companion is at 0, who may still act if the table says so, as in Play. */
  down: string | null
  /** Uses left before the roll; null for a thing with none to count. */
  usesLeft: number | null
}

/** "Spends 2 EP, leaves 8", before the roll and after it. */
export function spendLine({ parts, left }: RollCost, after = false): string {
  const cost = parts.join(', ')
  if (left === null) return buildRollCopy(after ? 'spent' : 'spends', { cost })
  return buildRollCopy(after ? 'spentLeft' : 'spendsLeaves', { cost, left })
}

/** The EP or AP the action's payer has now. */
function pool(units: ActivationUnits, action: PlayAction): number {
  if (action.companion) {
    const now = companionNow(units, action.companion)
    return now ? resolvePoolStart(now.partner.currentEP, now.maxEP) : 0
  }
  if (action.currency === 'AP') {
    if (!units.pilot) return 0
    const pilot = units.store.get('pilot', units.pilot.id) ?? units.pilot
    const crawlerTechLevel = resolveEffectiveCrawlerLevel(pilot, units.crawler)
    return resolvePoolStart(pilot.currentAP, pilotMaxAP({ ...pilot, crawlerTechLevel }))
  }
  if (!units.mech) return 0
  const mech = units.store.get('mech', units.mech.id) ?? units.mech
  return resolvePoolStart(mech.currentEP, mechMaxEP(mech, resolveChassisRef(mech.chassisRef)))
}

/** The Heat of whoever makes it, and its cap. */
function heatNow(units: ActivationUnits, action: PlayAction) {
  const companion = action.companion ? companionNow(units, action.companion) : null
  if (companion) return { currentHeat: companion.currentHeat, heatCap: companion.heatCap }
  if (!units.mech) return { currentHeat: 0, heatCap: Number.MAX_SAFE_INTEGER }
  const mech = units.store.get('mech', units.mech.id) ?? units.mech
  return {
    currentHeat: resolveGauge(mech.currentHeat),
    heatCap: mechMaxHeat(mech, resolveChassisRef(mech.chassisRef))
  }
}

/** Why the mech cannot act: Shut down, at 0 SP or Destroyed. Its Escape, and its companions, still can. */
function mechStopped(units: ActivationUnits, { action, companion }: PlayAction): string | null {
  if (companion || !units.mech) return null
  const mech = units.store.get('mech', units.mech.id) ?? units.mech
  if (mechCanAct(mech) || action.traits?.some(trait => trait.type === 'Escape')) return null
  const down = isDown(mech.currentSP) || mechHasCondition(mech, 'Destroyed')
  return buildRollCopy(down ? 'mechDown' : 'mechShut')
}

/** Whether the pilot or the companion that makes it is at 0, said before the roll. */
function downNow(units: ActivationUnits, { companion, currency }: PlayAction): string | null {
  if (companion) {
    const now = companionNow(units, companion)
    return isDown(now?.partner.currentSP)
      ? buildRollCopy('downAtZero', { name: companion.name, vital: buildRollCopy('sp') })
      : null
  }
  if (currency !== 'AP' || !units.pilot) return null
  const pilot = units.store.get('pilot', units.pilot.id) ?? units.pilot
  return isDown(pilot.currentHP)
    ? buildRollCopy('downAtZero', { name: pilot.name, vital: buildRollCopy('hp') })
    : null
}

/** What rolling `action` now spends, with the player's picks for its X. */
export function rollCost(
  units: ActivationUnits,
  action: PlayAction,
  picks: RollPicks,
  heatScale: number
): RollCost {
  const economy = rollEconomy(action, picks, heatScale)
  const { currency } = action
  const uses = actionUsesLeft(units, action)
  const have = pool(units, action)
  const gate = activationHeatGate({
    currency,
    onFoot: false,
    heat: economy.heat,
    ...heatNow(units, action)
  })
  const parts = [
    ...(economy.epCost > 0
      ? [buildRollCopy(currency === 'AP' ? 'ap' : 'ep', { count: economy.epCost })]
      : []),
    ...(gate.applies && economy.heat > 0
      ? [buildRollCopy('plusHeat', { heat: economy.heat })]
      : []),
    ...(uses ? [buildRollCopy('oneUse')] : [])
  ]
  const left =
    parts.length !== 1
      ? null
      : economy.epCost > 0
        ? have - economy.epCost
        : uses
          ? uses.left - 1
          : null
  const refused =
    mechStopped(units, action) ??
    (economy.epCost > have
      ? buildRollCopy(currency === 'AP' ? 'shortOfAp' : 'shortOfEp', { left: have })
      : uses !== null && uses.left <= 0
        ? buildRollCopy('noUsesLeft')
        : gate.ok
          ? null
          : buildRollCopy('overHeatCap'))
  return {
    parts,
    heat: gate.applies ? economy.heat : 0,
    left,
    refused,
    down: downNow(units, action),
    usesLeft: uses?.left ?? null
  }
}

/** The Tech Level the unit's items read, as its sheet's own rows do. */
export const techLevelOf = (unit: RollUnit): number | undefined =>
  unit.kind === 'pilot'
    ? resolveEffectiveCrawlerLevel(unit.pilot, unit.crawler)
    : unit.crawler?.techLevel

/**
 * Every table the sheet's Roll gets to: an action's, one it rolls on a hit, a
 * bay's, a core one. A broken item's too: it rolls nowhere until repaired.
 */
export function tablesReached(unit: RollUnit): Set<string> {
  const byAction = unitActions(unit)
    .filter(rolled)
    .flatMap(({ action }) => [
      ownRollTable(action) ?? [],
      onAHitTable(action) ?? [],
      atTwentyTable(action) ?? []
    ])
  const crawler = unit.kind === 'crawler' ? unit.crawler : null
  const bays = crawler?.crawlerBays ?? []
  const byBay = bays.map(entry => bayTable(resolveCrawlerBay(entry.bayRef), crawler?.type) ?? [])
  return new Set([...byAction.flat(), ...byBay.flat(), ...otherTables()])
}

/** The units a roll reads and pays with. */
export const ownUnits = (unit: RollUnit): Pick<ActivationUnits, 'pilot' | 'mech' | 'crawler'> => ({
  pilot: unit.kind === 'crawler' ? null : unit.pilot,
  mech: unit.kind === 'mech' ? unit.mech : null,
  crawler: unit.crawler
})
