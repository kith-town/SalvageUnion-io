/**
 * An encounter's view-model (ADR-059), pure: its address, a blank one, and the
 * edits the encounter page makes to its opposition, its groups and its tables. The
 * opposition is drawn with the Opposition's own model (`opposition.model.ts`),
 * so an encounter fields exactly what Play's + Add would.
 */

import type { TrayNpcBody } from 'game-domain/games/encounters'
import { instanceName, numberFirst } from 'game-domain/games/encounters'
import type { Encounter, EncounterGroup, EncounterOpponent } from 'game-domain/schemas/encounter'
import {
  ENCOUNTER_MAX_GROUP_NAME,
  ENCOUNTER_MAX_GROUPS,
  ENCOUNTER_MAX_NAME,
  ENCOUNTER_MAX_OPPOSITION,
  ENCOUNTER_MAX_TABLES,
  ENCOUNTER_MAX_WAVE
} from 'game-domain/schemas/encounter'
import { resolvePool } from 'salvageunion-reference/rules'
import type { HeaderMenuItem } from '../../components/index'
import { copyName } from '../../lib/copyEntity'
import { buildPrepCopy } from '../../messages/build-prep'
import { npcKind } from '../../play/mediator/npcActions.model'
import type { TrayNpc } from '../../play/mediator/opposition.model'
import { newTrayNpc, readTrayNpc } from '../../play/mediator/opposition.model'
import type { EncounterCreateInput } from '../../replica/collections'

/** An encounter's page, in the Builder. */
export function encounterHref(encounterId: string): string {
  return `/encounters/${encounterId}`
}

/** What + New encounter makes: a name and nothing yet. */
export function blankEncounter(name = buildPrepCopy('newEncounter')): EncounterCreateInput {
  return { schemaVersion: 1, name, opposition: [], tables: [], notes: '' }
}

/**
 * Make a copy: everything but its name, which is numbered past the names
 * `taken` on the shelf (`Ambush 2`) and still fits, and its opposition's HP,
 * which starts full.
 */
export function encounterCopy(
  encounter: Encounter,
  taken: readonly string[] = []
): EncounterCreateInput {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = encounter
  return {
    ...rest,
    name: copyName(encounter.name, taken).slice(0, ENCOUNTER_MAX_NAME),
    opposition: rest.opposition.map(o => atHp(o, o.maxHp))
  }
}

/**
 * A tray NPC the picker drew, as the encounter keeps it: without the live
 * state a fight gives it, under an id of its own.
 */
export function opponentFrom(npc: TrayNpcBody, id: string): EncounterOpponent {
  return {
    id,
    refSchema: npc.refSchema,
    refSlug: npc.refSlug,
    ...(npc.refPattern === undefined ? {} : { refPattern: npc.refPattern }),
    ...(npc.userPattern === undefined ? {} : { userPattern: npc.userPattern }),
    ...(npc.built === undefined ? {} : { built: npc.built }),
    name: npc.name,
    maxHp: npc.maxHp,
    statKind: npc.statKind
  }
}

/**
 * The opposition with a removed opponent back where it stood (Undo, MD2-20):
 * unchanged when it is there already or there is no room, and alone when the
 * group it fought in has gone since.
 */
export function restoredOpponent(
  encounter: Pick<Encounter, 'opposition' | 'groups'>,
  opponent: EncounterOpponent,
  at: number
): EncounterOpponent[] {
  const { opposition } = encounter
  if (opposition.some(o => o.id === opponent.id) || !hasRoomFor(encounter)) return [...opposition]
  const { groupId, ...alone } = opponent
  const grouped = (encounter.groups ?? []).some(g => g.id === groupId)
  const back = grouped ? opponent : alone
  const index = Math.max(0, Math.min(at, opposition.length))
  return [...opposition.slice(0, index), back, ...opposition.slice(index)]
}

/**
 * The opposition with a copy of one opponent right after it, named apart
 * ("Raider 1", then "Raider 2": `numberFirst`), in the same group; unchanged
 * with no room.
 */
export function duplicateOpponent(
  encounter: Pick<Encounter, 'opposition'>,
  opponentId: string,
  id: string
): EncounterOpponent[] {
  const at = encounter.opposition.findIndex(o => o.id === opponentId)
  const source = encounter.opposition[at]
  if (source === undefined || !hasRoomFor(encounter)) return [...encounter.opposition]
  // The copy is a fresh one: what was counted off the first is not off it.
  const { currentHp: _counted, ...fresh } = source
  const copy = {
    ...fresh,
    id,
    name: instanceName(
      source.name,
      encounter.opposition.map(o => o.name)
    )
  }
  return withAdded(
    [...encounter.opposition.slice(0, at + 1), copy, ...encounter.opposition.slice(at + 1)],
    copy
  )
}

/** The opposition once `added` has joined it: a second of a kind numbers the first ("Raider 1"). */
function withAdded(
  opposition: readonly EncounterOpponent[],
  added: Pick<EncounterOpponent, 'name'>
): EncounterOpponent[] {
  return [...numberFirst(opposition, added.name)]
}

/**
 * The opposition with `count` more of one kind (r7 C13), each drawn by `draw`
 * from the names already in it and numbered as every add is; it stops at the
 * encounter's room.
 */
export function withCopies(
  opposition: readonly EncounterOpponent[],
  count: number,
  draw: (names: string[]) => TrayNpcBody
): EncounterOpponent[] {
  let next = [...opposition]
  for (let i = 0; i < count && hasRoomFor({ opposition: next }); i++) {
    const added = opponentFrom(draw(next.map(o => o.name)), crypto.randomUUID())
    next = withAdded([...next, added], added)
  }
  return next
}

/**
 * The opposition with one more drawn from a Reference denizen (its page's "Add
 * to an encounter"), named apart from the rest; `null` with no room.
 */
export function oppositionWith(
  encounter: Pick<Encounter, 'opposition'>,
  schema: Parameters<typeof newTrayNpc>[0],
  entity: Parameters<typeof newTrayNpc>[1],
  id: string,
  now: string
): EncounterOpponent[] | null {
  if (!hasRoomFor(encounter)) return null
  const body = newTrayNpc(
    schema,
    entity,
    encounter.opposition.map(o => o.name),
    now
  )
  const added = opponentFrom(body, id)
  return withAdded([...encounter.opposition, added], added)
}

/**
 * The opposition after one of the Mediator's designs was redesigned (ADR-067
 * §1, as amended): every opponent drawn from it takes the design's new stat
 * block (`built`, HP or SP), and its new name where it still went by the old
 * one. `null` when the encounter fields none of it, or nothing changed.
 */
export function redesignedOpposition(
  opposition: readonly EncounterOpponent[],
  npcId: string,
  design: { built: NonNullable<EncounterOpponent['built']>; maxHp: number; statKind: 'hp' | 'sp' }
): EncounterOpponent[] | null {
  let changed = false
  const next = opposition.map(opponent => {
    if (opponent.built?.npcId !== npcId) return opponent
    const renamed = opponent.name === opponent.built.name ? design.built.name : opponent.name
    const redrawn = { ...opponent, ...design, name: renamed }
    const { currentHp: left, ...fresh } = redrawn
    // HP counted off says nothing about SP, so a changed kind starts full.
    const updated =
      left === undefined || design.statKind !== opponent.statKind ? fresh : atHp(fresh, left)
    if (JSON.stringify(updated) !== JSON.stringify(opponent)) changed = true
    return updated
  })
  return changed ? next : null
}

/** The encounters that field the saved NPC `npcId`, in the order given (MD3-08). */
export function encountersFielding<E extends Pick<Encounter, 'opposition'>>(
  encounters: readonly E[],
  npcId: string
): E[] {
  return encounters.filter(e => e.opposition.some(o => o.built?.npcId === npcId))
}

/**
 * The opposition without the saved NPC `npcId`, whatever name each copy went
 * by: deleting a design takes it out of what was prepared with it. Null when
 * it fields none, so the encounter is not written.
 */
export function withoutDesign(
  opposition: readonly EncounterOpponent[],
  npcId: string
): EncounterOpponent[] | null {
  const next = opposition.filter(o => o.built?.npcId !== npcId)
  return next.length === opposition.length ? null : next
}

/** Whether another opponent fits. */
export function hasRoomFor(encounter: Pick<Encounter, 'opposition'>): boolean {
  return encounter.opposition.length < ENCOUNTER_MAX_OPPOSITION
}

/** What an opponent has left: its full HP or SP until any is counted off. */
export function hpOf(opponent: Pick<EncounterOpponent, 'currentHp' | 'maxHp'>): number {
  return resolvePool(opponent.currentHp, opponent.maxHp)
}

/** The opponent with `hp` left; at full, nothing is kept. */
export function atHp(opponent: EncounterOpponent, hp: number): EncounterOpponent {
  const { currentHp: _was, ...rest } = opponent
  return hp >= opponent.maxHp ? rest : { ...rest, currentHp: Math.max(0, hp) }
}

/** What opponents have left, by id. */
export type HpLeft = Readonly<Record<string, number>>

/** The opposition with each opponent named in `left` at that HP. */
export function withHp(
  opposition: readonly EncounterOpponent[],
  left: HpLeft
): EncounterOpponent[] {
  return opposition.map(o => {
    const hp = left[o.id]
    return hp === undefined ? o : atHp(o, hp)
  })
}

/** What each opponent has left, to put back later. */
export function hpLeft(opposition: readonly EncounterOpponent[]): HpLeft {
  return Object.fromEntries(opposition.map(o => [o.id, hpOf(o)]))
}

/** What Undo of All to full counts: `had` again, but for anyone counted down since. */
export function hpPutBack(opposition: readonly EncounterOpponent[], had: HpLeft): HpLeft {
  const full = new Set(opposition.filter(o => hpOf(o) >= o.maxHp).map(o => o.id))
  return Object.fromEntries(Object.entries(had).filter(([id]) => full.has(id)))
}

/** An opponent read the way the Opposition reads a tray row, with what it has left. */
export function opponentAsTray(opponent: EncounterOpponent): TrayNpc {
  return readTrayNpc({ _id: opponent.id, body: { ...opponent, currentHp: hpOf(opponent) } })
}

/**
 * What a row is, beside its name: its kind, then what it was drawn from where
 * the name no longer says ("Bio-Titan · Scylla" for a renamed Scylla, "Mech ·
 * Hussar" for a Hussar renamed for its pattern alone, "Bio-Titan" for a design
 * built from one). A plain NPC under its own name has nothing to add.
 */
export function opponentNote(opponent: EncounterOpponent): string | undefined {
  const { entity, pattern } = opponentAsTray(opponent)
  const named = opponent.name.trim().toLowerCase()
  // What the name already says is not said twice ("Bobcat · Mr Miner" names both).
  const source = [entity?.name, pattern?.name].filter(
    (part): part is string => typeof part === 'string' && !named.includes(part.toLowerCase())
  )
  // A design is the kind it was built from (its own name is its source).
  const kind = { refSchema: opponent.refSchema, builtKind: opponent.built?.kind ?? null }
  if ((kind.builtKind ?? kind.refSchema) === 'npcs' && source.length === 0) return undefined
  return [npcKind(kind), ...source].join(' · ')
}

/** The tables with `name` pinned last, once; unchanged when it is pinned or there is no room. */
export function pinTable(tables: readonly string[], name: string): string[] {
  if (tables.includes(name) || tables.length >= ENCOUNTER_MAX_TABLES) return [...tables]
  return [...tables, name]
}

/** The tables without `name`. */
export function unpinTable(tables: readonly string[], name: string): string[] {
  return tables.filter(t => t !== name)
}

/** An encounter's groups; one built before groups has none. */
export function groupsOf(encounter: Pick<Encounter, 'groups'>): EncounterGroup[] {
  return encounter.groups ?? []
}

/** Whether another group fits. */
export function hasRoomForGroup(encounter: Pick<Encounter, 'groups'>): boolean {
  return groupsOf(encounter).length < ENCOUNTER_MAX_GROUPS
}

/** The waves a group can arrive in: 1 with the encounter, the rest held back. */
export const WAVES: readonly number[] = Array.from({ length: ENCOUNTER_MAX_WAVE }, (_, i) => i + 1)

/** A group's name as typed, trimmed and cut to fit; blank when nothing is left. */
export function groupName(typed: string): string {
  return typed.trim().slice(0, ENCOUNTER_MAX_GROUP_NAME).trim()
}

/** The groups with a new one last, arriving with the encounter; unchanged when there is no room. */
export function addGroup(
  encounter: Pick<Encounter, 'groups'>,
  name: string,
  id: string
): EncounterGroup[] {
  const groups = groupsOf(encounter)
  if (!hasRoomForGroup(encounter)) return [...groups]
  return [...groups, { id, name, wave: 1 }]
}

/** The groups with one renamed. */
export function renameGroup(
  groups: readonly EncounterGroup[],
  groupId: string,
  name: string
): EncounterGroup[] {
  return groups.map(g => (g.id === groupId ? { ...g, name } : g))
}

/** The groups with one arriving in `wave`. */
export function setGroupWave(
  groups: readonly EncounterGroup[],
  groupId: string,
  wave: number
): EncounterGroup[] {
  return groups.map(g => (g.id === groupId ? { ...g, wave } : g))
}

/** Remove a group: its opponents stay in the encounter, each fighting alone. */
export function removeGroup(
  encounter: Pick<Encounter, 'groups' | 'opposition'>,
  groupId: string
): Pick<Encounter, 'groups' | 'opposition'> {
  return {
    groups: groupsOf(encounter).filter(g => g.id !== groupId),
    opposition: encounter.opposition.map(o => (o.groupId === groupId ? alone(o) : o))
  }
}

/** The opposition with one opponent moved into a group, or out of every group (`null`). */
export function moveToGroup(
  opposition: readonly EncounterOpponent[],
  opponentId: string,
  groupId: string | null
): EncounterOpponent[] {
  return opposition.map(o => {
    if (o.id !== opponentId) return o
    return groupId === null ? alone(o) : { ...o, groupId }
  })
}

function alone(opponent: EncounterOpponent): EncounterOpponent {
  const { groupId: _group, ...rest } = opponent
  return rest
}

/** One block of the opposition as the page lists it: a group and its members, or those alone. */
export type OppositionBlock = { group: EncounterGroup | null; opponents: EncounterOpponent[] }

/**
 * The opposition in the order it arrives: those fighting alone first (they
 * come with the encounter), then each group by wave, in the order they were
 * made. An empty group still shows, so it can be filled or removed.
 */
export function oppositionBlocks(
  encounter: Pick<Encounter, 'groups' | 'opposition'>
): OppositionBlock[] {
  const groups = groupsOf(encounter)
  const known = new Set(groups.map(g => g.id))
  const solo = encounter.opposition.filter(o => o.groupId === undefined || !known.has(o.groupId))
  const byWave = [...groups].sort((a, b) => a.wave - b.wave)
  return [
    ...(solo.length > 0 || groups.length === 0 ? [{ group: null, opponents: solo }] : []),
    ...byWave.map(group => ({
      group,
      opponents: encounter.opposition.filter(o => o.groupId === group.id)
    }))
  ]
}

/** "Wave 1", or "Wave 2 · held back". */
export function waveLabel(wave: number): string {
  return wave <= 1 ? buildPrepCopy('waveOne') : buildPrepCopy('waveHeld', { wave })
}

/** The opponent menu's group rows: move to each other group, or out of the one it is in. */
export function moveMenu(
  opponent: EncounterOpponent,
  groups: readonly EncounterGroup[],
  move: (groupId: string | null) => void
): HeaderMenuItem[] {
  const into = groups
    .filter(g => g.id !== opponent.groupId)
    .map(g => ({
      id: `move-${g.id}`,
      label: buildPrepCopy('moveTo', { name: g.name }),
      onSelect: () => move(g.id)
    }))
  return opponent.groupId === undefined
    ? into
    : [...into, { id: 'alone', label: buildPrepCopy('fightAlone'), onSelect: () => move(null) }]
}
