/**
 * The Opposition's rules: what an NPC tracks (HP or SP), when it is down, the
 * Morale roll (Core Book p.268), and what an important NPC adds (p.255).
 *
 * Pure apart from the reference lookups, and the die is injected, so tests
 * pick the roll. The Mediator's Opposition reads its rows through these
 * (`play/mediator/opposition.model.ts`).
 */

import type { EncounterNpc } from 'game-domain/schemas/encounterNpc'
import type { RefEntity } from 'salvageunion-reference'
import {
  getEntitySlug,
  getHitPoints,
  getStructurePoints,
  NO_EFFECT,
  nameToSlug,
  resultForTable,
  rollOnTable,
  SalvageUnionReference
} from 'salvageunion-reference'
import type { Roll } from 'salvageunion-reference/rules'
import { mechMaxEP, mechMaxHeat, mechMaxSP, performHeatCheck } from 'salvageunion-reference/rules'

/** One Morale roll, as an encounter NPC stores its last one. */
export type MoraleRoll = NonNullable<EncounterNpc['lastMediatorRoll']>

/** A drawn pattern, whose loadout (if it lists one) is item names. */
export type DrawnLoadout = object | null

/** The slugs of the items a drawn pattern lists under `key`. */
function loadoutSlugs(loadout: DrawnLoadout, key: 'systems' | 'modules'): string[] {
  const items = loadout !== null && key in loadout ? (loadout as Record<string, unknown>)[key] : []
  return Array.isArray(items)
    ? items.flatMap(item =>
        typeof item?.name === 'string' ? [nameToSlug(item.name as string)] : []
      )
    : []
}

/**
 * A chassis drawn with a loadout reads the maxima a mech of that pattern
 * would (its installed contributions included, `mechMax*`), so an NPC and a
 * PC of one pattern agree. Null for anything that is not a chassis.
 */
function chassisMaxima(entity: RefEntity, loadout: DrawnLoadout) {
  if (!('energyPoints' in entity) || !('heatCapacity' in entity)) return null
  if (typeof entity.energyPoints !== 'number' || typeof entity.heatCapacity !== 'number')
    return null
  const mech = {
    chassisRef: getEntitySlug(entity),
    systems: loadoutSlugs(loadout, 'systems'),
    modules: loadoutSlugs(loadout, 'modules')
  }
  const chassis = entity as Parameters<typeof mechMaxSP>[1]
  return {
    sp: mechMaxSP(mech, chassis),
    ep: mechMaxEP(mech, chassis),
    heat: mechMaxHeat(mech, chassis)
  }
}

/** A reference entity's HP or SP, whichever it tracks; a chassis's over its drawn loadout. */
export function trackOf(
  entity: RefEntity,
  loadout: DrawnLoadout = null
): { maxHp: number; statKind: 'hp' | 'sp' } {
  const mech = chassisMaxima(entity, loadout)
  if (mech !== null) return { maxHp: mech.sp, statKind: 'sp' }
  const structurePoints = getStructurePoints(entity)
  if (structurePoints !== undefined) return { maxHp: structurePoints, statKind: 'sp' }
  const hitPoints = getHitPoints(entity)
  if (hitPoints !== undefined) return { maxHp: hitPoints, statKind: 'hp' }
  return { maxHp: 0, statKind: 'hp' }
}

/**
 * At 0 HP or SP an NPC is down. Shown as down, never removed for you
 * (ADR-007). A row with no tracked maximum is never down.
 */
export function isDown(currentHp: number, maxHp: number): boolean {
  return maxHp > 0 && currentHp <= 0
}

/**
 * Roll Morale: a d20 on the reference "Morale" table (Core Book p.268). Null
 * when the table cannot be read, so the button says so rather than inventing a
 * result; a roll that lands on no row reads `NO_EFFECT`, as everywhere else.
 */
export function rollMorale(rollD20: () => number, now: string): MoraleRoll | null {
  return rollMediatorTable('morale', rollD20, now)
}

/** Roll Reaction: a d20 on the "Reaction Roll" table (Core Book p.267-268), as `rollMorale`. */
export function rollReaction(rollD20: () => number, now: string): MoraleRoll | null {
  return rollMediatorTable('reaction', rollD20, now)
}

/** The reference roll table each group roll reads, by its slug. */
const GROUP_TABLES = { morale: 'morale', reaction: 'reaction-roll' } as const

/** The book's name for a group roll's table ("Reaction Roll", "Morale"). */
export function groupTableName(id: keyof typeof GROUP_TABLES): string {
  return SalvageUnionReference.RollTables.getBySlug(GROUP_TABLES[id])?.name ?? id
}

function rollMediatorTable(
  id: keyof typeof GROUP_TABLES,
  rollD20: () => number,
  now: string
): MoraleRoll | null {
  const table = SalvageUnionReference.RollTables.getBySlug(GROUP_TABLES[id])
  const outcome = rollOnTable(table?.table, rollD20)
  if (!outcome.success || outcome.kind === 'columns') return null
  if (outcome.kind === 'no-effect') {
    return { table: id, roll: outcome.roll, value: NO_EFFECT, rolledAt: now }
  }
  return {
    table: id,
    roll: outcome.roll,
    ...(outcome.label === undefined ? {} : { label: outcome.label }),
    value: outcome.value,
    rolledAt: now
  }
}

/** What an NPC's Morale check reads (Core Book p.268). */
type MoraleRead = {
  refSchema: string | null
  currentHp: number
  maxHp: number
  lastRoll: Pick<MoraleRoll, 'table'> | null
}

/** A Morale check or the Retreat it led to has been rolled since. */
const moraleChecked = (npc: Pick<MoraleRead, 'lastRoll'>) =>
  npc.lastRoll?.table === 'morale' || npc.lastRoll?.table === 'retreat'

/**
 * Whether a roll on `table` is kept on the NPC: its row holds one, and a
 * Reaction over its Morale would read the check as due again.
 */
export const keepsRoll = (npc: Pick<MoraleRead, 'lastRoll'>, table: 'reaction' | 'morale') =>
  table === 'morale' || !moraleChecked(npc)

/** The book checks a Mech's and a Creature's own Morale; others check as a group. */
const CHECKS_ALONE = new Set(['chassis', 'creatures', 'bio-titans'])

/**
 * Whether the book has this kind check Morale on its own (Core Book p.268):
 * a Mech or a Creature. Any other NPC checks with its group, so its own card
 * shows no Morale line until one is rolled for it (r6 B5).
 */
export function checksMoraleAlone(refSchema: string | null): boolean {
  return refSchema !== null && CHECKS_ALONE.has(refSchema)
}

/** The longest name a group takes (`EncounterNpcSchema`'s `group.name`). */
const GROUP_NAME_MAX = 40

/**
 * Units added in one go form a group (r6 B5, Core Book p.268): of the bodies
 * fielded together, two or more of one kind fighting alone get one group,
 * named for what they are, so its Morale prompt fires when half are down.
 * Bodies already in a group, and a kind fielded once, are left as they are.
 */
export function groupedInOneGo<
  T extends {
    refSchema?: string
    refSlug?: string
    refName?: string
    name: string
    group?: unknown
  }
>(bodies: readonly T[], newId: () => string): T[] {
  const kindOf = (b: T) =>
    b.group === undefined && b.refSchema && b.refSlug ? `${b.refSchema}:${b.refSlug}` : null
  const counts = new Map<string, number>()
  for (const b of bodies) {
    const kind = kindOf(b)
    if (kind !== null) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  const groups = new Map<string, { id: string; name: string }>()
  return bodies.map(b => {
    const kind = kindOf(b)
    if (kind === null || (counts.get(kind) ?? 0) < 2) return b
    let group = groups.get(kind)
    if (group === undefined) {
      const name = (b.refName ?? b.name.replace(/\s+\d+$/, '')).trim().slice(0, GROUP_NAME_MAX)
      group = { id: newId(), name: name === '' ? 'Group' : name }
      groups.set(kind, group)
    }
    return { ...b, group }
  })
}

/**
 * Whether one NPC's Morale check is due (Core Book p.268): a Mech at 50% or
 * less of its SP, a Creature at 50% or less of its HP, still standing, with
 * no Morale roll made for it since. Due is a prompt; the Mediator rolls it
 * (ADR-007), and nothing retreats on its own.
 */
export function moraleDue(npc: MoraleRead): boolean {
  if (npc.refSchema === null || !CHECKS_ALONE.has(npc.refSchema)) return false
  if (npc.maxHp <= 0 || npc.currentHp <= 0 || moraleChecked(npc)) return false
  return npc.currentHp * 2 <= npc.maxHp
}

/**
 * Whether a group's Morale check is due (Core Book p.268): half or more of
 * it down, someone still standing, and no Morale roll made for those standing
 * since.
 */
export function groupMoraleDue(members: readonly MoraleRead[]): boolean {
  const down = members.filter(m => m.maxHp > 0 && m.currentHp <= 0)
  const standing = members.filter(m => !down.includes(m))
  if (down.length === 0 || standing.length === 0) return false
  return down.length * 2 >= members.length && !standing.every(moraleChecked)
}

/**
 * What marking an NPC important adds (Workshop Manual p.254-255): a mech
 * tracks its chassis's EP and Heat, and any of them may roll its Critical
 * table at 0, Critical Damage for SP and Critical Injury for HP. Bio-Titans
 * and Meld have their own rules at 0 SP, so they are never marked.
 */
export type ImportantTrack = {
  reactor: { maxEp: number; heatCap: number } | null
  critical: 'critical-damage' | 'critical-injury'
}

/** Null when the NPC cannot be marked important. */
export function importantTrackOf(
  schema: string | null,
  entity: RefEntity | null,
  statKind: 'hp' | 'sp',
  loadout: DrawnLoadout = null
): ImportantTrack | null {
  if (schema === 'bio-titans' || schema === 'meld') return null
  const mech = entity === null ? null : chassisMaxima(entity, loadout)
  const reactor = mech === null ? null : { maxEp: mech.ep, heatCap: mech.heat }
  return { reactor, critical: statKind === 'sp' ? 'critical-damage' : 'critical-injury' }
}

/** The tables only an important NPC rolls, by their stored ids. */
const IMPORTANT_TABLES = ['critical-damage', 'critical-injury', 'heat-check'] as const

/** A table only an important NPC rolls. */
export type ImportantTable = (typeof IMPORTANT_TABLES)[number]

/** A stored roll on one of them. */
export type ImportantRoll = MoraleRoll & { table: ImportantTable }

/** Whether a stored roll reads as one (an older or odd row may not). */
export function isImportantRoll(value: unknown): value is ImportantRoll {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.roll === 'number' && (IMPORTANT_TABLES as readonly unknown[]).includes(v.table)
}

/** The reference roll table a Critical id names: its slug is the id. */
export function criticalTable(table: ImportantTrack['critical']) {
  return SalvageUnionReference.RollTables.getBySlug(table)
}

/** A Critical roll: the row it landed on, and the HP or SP it sets (1 on a 20). */
export type NpcCritical = { result: ImportantRoll; nextHp: number | null }

/**
 * Roll an important NPC's Critical table at 0 (Workshop Manual p.255): the
 * book's row, verbatim. Only a Miraculous Survival changes a number, to 1, the
 * one result that applies itself (play.md §14.3); the rest are the Mediator's
 * to narrate. Null when the table cannot be read.
 */
export function rollNpcCritical(
  table: ImportantTrack['critical'],
  rollD20: () => number,
  now: string
): NpcCritical | null {
  const outcome = rollOnTable(criticalTable(table)?.table, rollD20)
  if (!outcome.success || outcome.kind !== 'flat') return null
  return {
    result: {
      table,
      roll: outcome.roll,
      ...(outcome.label === undefined ? {} : { label: outcome.label }),
      value: outcome.value,
      rolledAt: now
    },
    nextHp: outcome.roll === 20 ? 1 : null
  }
}

/** The Reactor Overload table, by its slug. */
export const REACTOR_OVERLOAD = 'reactor-overload'

/**
 * A Heat Check as it fell: the check's d20 against the Heat, and on an
 * overload the Reactor Overload row it landed on, verbatim. `nextSp` is the
 * SP an overheat leaves.
 */
export type NpcHeatCheck = {
  roll: number
  heat: number
  overload: { roll: number; label: string | null; value: string } | null
  nextSp: number
}

/**
 * An important mech's Heat Check (Core Book p.234), the pilot's own rule
 * (`performHeatCheck`): a d20 at or under its Heat overloads, and the
 * Reactor Overload row is read. An overheat's SP damage applies, as it does
 * to a pilot's mech; a destroyed System or Module, a meltdown and a shutdown
 * are the Mediator's to narrate (ADR-007). Null when the table cannot be read.
 */
export function npcHeatCheck(
  heat: number,
  currentSp: number,
  roll: Roll,
  now: string
): NpcHeatCheck | null {
  const effect = performHeatCheck({ heat, currentSP: currentSp, roll, now: () => new Date(now) })
  const { heatCheckRoll, overloaded, overloadRoll } = effect.result
  if (!overloaded || overloadRoll === undefined) {
    return { roll: heatCheckRoll, heat, overload: null, nextSp: currentSp }
  }
  const row = resultForTable(
    SalvageUnionReference.RollTables.getBySlug(REACTOR_OVERLOAD)?.table,
    overloadRoll
  )
  if (!row.success) return null
  return {
    roll: heatCheckRoll,
    heat,
    overload: { roll: overloadRoll, label: row.result.label ?? null, value: row.result.value },
    nextSp: effect.nextSP
  }
}
