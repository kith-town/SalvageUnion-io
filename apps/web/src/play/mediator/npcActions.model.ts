/**
 * The chosen NPC's actions, flattened like a player's list (play.md §10): every
 * action the reference gives the NPC's entity (an NPC's, a squad's, a
 * Bio-Titan's, a chassis's abilities), those of the Systems and Modules it
 * carries itself (a drone's), and for a mech drawn as a pattern each of the
 * pattern's Systems and Modules, sorted by action type as the player's
 * list sorts them (`typeRank`: Turn, Short, Long, Reaction, Free, …), each in
 * its book order. Pure apart from the reference lookups.
 */

import type { RefEntity, RefMetaAction, RefMetaEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { ownItems } from '../../lib/npcs/ownItems'
import type { ActionTypeKey } from '../playActions.model'
import { actionTypeOf, typeRank } from '../playActions.model'
import type { TrayNpc } from './opposition.model'

/** One NPC action as its row draws it. */
export type NpcAction = {
  key: string
  name: string
  type: ActionTypeKey
  action: RefMetaAction
  /** Whose it is: the entity, or the pattern's System or Module. */
  source: string
}

function actionsOf(entity: RefMetaEntity): RefMetaAction[] {
  return (SalvageUnionReference.resolveActions(entity) ?? []).filter(a => !a.hidden)
}

/** A pattern's System or Module by its printed name. */
export function patternItem(schema: 'systems' | 'modules', name: string): RefMetaEntity | null {
  return SalvageUnionReference.getByNameIn(schema, name) ?? null
}

/** The names a pattern installs, in its order, for one schema. */
export function installed(pattern: TrayNpc['pattern'], key: 'systems' | 'modules'): string[] {
  if (pattern === null || !(key in pattern)) return []
  const list = (pattern as Record<string, unknown>)[key]
  if (!Array.isArray(list)) return []
  return list.flatMap((item: unknown) => {
    if (typeof item === 'string') return [item]
    if (item && typeof item === 'object' && 'name' in item && typeof item.name === 'string') {
      return [item.name]
    }
    return []
  })
}

/** Every action of a tray NPC, sorted by action type. */
export function npcActions(npc: Pick<TrayNpc, 'id' | 'entity' | 'pattern'>): NpcAction[] {
  const entity: RefEntity | null = npc.entity
  if (entity === null) return []
  const owners: { source: string; item: RefMetaEntity }[] = [
    { source: 'name' in entity ? String(entity.name) : 'NPC', item: entity as RefMetaEntity }
  ]
  // A drone's own Systems and Modules, its gun among them.
  for (const item of ownItems(entity)) owners.push({ source: item.name, item })
  for (const schema of ['systems', 'modules'] as const) {
    for (const name of installed(npc.pattern, schema)) {
      const item = patternItem(schema, name)
      if (item !== null) owners.push({ source: name, item })
    }
  }
  const all = owners.flatMap(({ source, item }, o) =>
    actionsOf(item).map(
      (action, i): NpcAction => ({
        key: `${npc.id}:${o}:${action.id ?? i}`,
        name: action.name,
        type: actionTypeOf(action),
        action,
        source
      })
    )
  )
  return all
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => typeRank(a.entry.type) - typeRank(b.entry.type) || a.i - b.i)
    .map(({ entry }) => entry)
}

/** The Uses a limited action has (its `Uses` trait), or null for an unlimited one (r8 B3). */
export function usesOf(action: RefMetaAction): number | null {
  const traits = (action as { traits?: { type?: unknown; amount?: unknown }[] }).traits ?? []
  const uses = traits.find(t => t.type === 'Uses' && typeof t.amount === 'number')
  return uses === undefined ? null : (uses.amount as number)
}

const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }

/**
 * How many Titanic Actions a Bio-Titan takes a round, as its Titanic Actions
 * entry says it ("can take three Titanic Actions"); null for any other action
 * (r8 B3).
 */
export function titanicOf(action: RefMetaAction): number | null {
  // The data's own name, matched, never said.
  if (!/^Titanic Actions/.test(action.name)) return null
  const content = (action as { content?: { value?: unknown }[] }).content ?? []
  for (const block of content) {
    if (typeof block.value !== 'string') continue
    const said = /\b(one|two|three|four|five|six|\d+) Titanic Actions/i.exec(block.value)?.[1]
    if (said === undefined) continue
    return COUNT_WORDS[said.toLowerCase()] ?? Number(said)
  }
  return null
}

/** What a row offers (r8 B3): Use and its roll, or nothing to press (a Passive, the Titanic count). */
export function usable(entry: Pick<NpcAction, 'type' | 'action'>): boolean {
  return entry.type !== 'Passive' && titanicOf(entry.action) === null
}

/** Its spent count, under an action's key in the unit's `usesSpent`. */
export const usesKey = (action: RefMetaAction): string => action.id ?? action.name

/**
 * What a unit has left of a count (r8 B3): a limited action's Uses, or its
 * Titanic Actions this round, which a later round has back.
 */
export function usesLeft(max: number, spent: number | undefined): number {
  return Math.max(0, max - (spent ?? 0))
}

export function titanicLeft(
  max: number,
  spent: { round: number; spent: number } | null,
  round: number
): number {
  return spent === null || spent.round !== round ? max : usesLeft(max, spent.spent)
}

/**
 * What an NPC is, as its box's chip says it: NPC, Mech, Squad, Bio-Titan, …
 * One of the Mediator's own designs is the kind it was built from.
 */
export function npcKind(
  npc: Pick<TrayNpc, 'refSchema'> & Partial<Pick<TrayNpc, 'builtKind'>>
): string {
  switch (npc.builtKind ?? npc.refSchema) {
    case 'chassis':
      return 'Mech'
    case 'squads':
      return 'Squad'
    case 'creatures':
      return 'Creature'
    case 'vehicles':
      return 'Vehicle'
    case 'drones':
      return 'Drone'
    case 'bio-titans':
      return 'Bio-Titan'
    case 'meld':
      return 'Meld'
    default:
      return 'NPC'
  }
}
