/**
 * Saved mech patterns: what a pattern keeps of a mech, what a mech
 * built from one starts as, and the reference shapes a pattern renders through.
 *
 * A pattern keeps the chassis and its loadout. Damage, Heat and cargo stay on
 * the mech; a mech built from a pattern starts fresh and records which pattern
 * it came from. Pure functions over the schemas — the stores and rooms
 * own the writes.
 */

import type { Mech } from 'game-domain/schemas/mech'
import type { MechPattern } from 'game-domain/schemas/pattern'
import type { RefChassis, RefEntity, RefObjectPattern } from 'salvageunion-reference'
import {
  computeMechCapacity,
  isLegalCreationChassis,
  MECH_CREATION_SCRAP_CAP,
  resolveChassisRef,
  resolveModuleRef,
  resolveSystemRef
} from 'salvageunion-reference/rules'
import type { CreateInput } from '../../replica/types'
import { mechScrap } from '../rules/mechScrap'
import { mechRuleBreaks } from '../rules/ruleBreaks'

/** What `patternStore.create` takes: the id and timestamp are minted on create. */
type PatternInput = Omit<MechPattern, 'id' | 'createdAt'>

/** Who may read a pattern — the three choices of Save as pattern. */
export type PatternVisibility = 'private' | 'link' | 'game'

/** A pattern's address: its public page, which the maker and its readers share. */
export function savedPatternHref(patternId: string): string {
  return `/p/pattern/${patternId}`
}

/**
 * The pattern a mech saves as: its chassis and loadout, a name and notes, and
 * nothing it has been through. Cargo stays on the mech with its Damage and Heat.
 */
export function patternFromMech(
  mech: Pick<Mech, 'chassisRef' | 'systems' | 'modules'>,
  { name, notes }: { name: string; notes: string }
): PatternInput {
  const trimmedNotes = notes.trim()
  return {
    schemaVersion: 1,
    name: name.trim(),
    chassisRef: mech.chassisRef,
    systems: [...mech.systems],
    modules: [...mech.modules],
    ...(trimmedNotes ? { notes: trimmedNotes } : {})
  }
}

/**
 * A copy of somebody's pattern for the reader's own shelf. Create mints
 * it a new id — a copy is never the same pattern (the copy rule in
 * `apps/web/src/routes/CLAUDE.md`).
 */
export function patternCopy(pattern: MechPattern): PatternInput {
  const { id: _id, createdAt: _createdAt, ...rest } = pattern
  return { ...rest, systems: [...rest.systems], modules: [...rest.modules] }
}

/**
 * A Mech built from a pattern gets its own name (r7 G5): the pattern's,
 * numbered from 1 past the names `taken` in the bay ("Longhaul 1",
 * "Longhaul 2"), never the bare pattern name, so a Mech and its pattern
 * never read alike. The sheet opens with it selected for typing.
 */
export function patternMechName(name: string, taken: readonly string[] = []): string {
  let n = 1
  while (taken.includes(`${name} ${n}`)) n += 1
  return `${name} ${n}`
}

/**
 * A fresh mech built from a pattern: the chassis and loadout, SP, EP and Heat
 * unset (full and empty by the pool rules), an empty hold — and the pattern it came from
 * (`sourcePattern`). Its name is the pattern's, numbered (`patternMechName`).
 */
export function mechFromPattern(
  pattern: MechPattern,
  taken: readonly string[] = []
): CreateInput<'mech'> {
  return {
    schemaVersion: 1,
    name: patternMechName(pattern.name, taken),
    chassisRef: pattern.chassisRef,
    systems: [...pattern.systems],
    modules: [...pattern.modules],
    cargoLots: [],
    conditions: [],
    sourcePattern: pattern.id
  }
}

/**
 * Whether a build is past what a new mech starts with (Mech Workshop
 * pp.94–95): a part above Tech 1, more Scrap than the starting 20, or more
 * slots than its chassis has. A confirm warns only then.
 */
export function pastStartingRules(
  unit: Pick<MechPattern, 'chassisRef' | 'systems' | 'modules'>
): boolean {
  const scrap = mechScrap(unit)
  return (
    scrap.total > MECH_CREATION_SCRAP_CAP ||
    scrap.byTechLevel.some(level => !isLegalCreationChassis(level.techLevel)) ||
    mechRuleBreaks(unit).length > 0
  )
}

/** The pattern's loadout as reference entities, in its stored order. */
export function patternLoadout(pattern: Pick<MechPattern, 'systems' | 'modules'>): {
  systems: RefEntity[]
  modules: RefEntity[]
} {
  return {
    systems: pattern.systems.flatMap(ref => resolveSystemRef(ref) ?? []),
    modules: pattern.modules.flatMap(ref => resolveModuleRef(ref) ?? [])
  }
}

/**
 * The slots a loadout fills and the budget it fills them from, as the mech
 * sheet counts them (`computeMechCapacity`: a multi-headed chassis's heads
 * add to the budget).
 */
export function loadoutSlots(unit: Pick<MechPattern, 'chassisRef' | 'systems' | 'modules'>) {
  return computeMechCapacity({
    chassisRef: unit.chassisRef,
    systems: unit.systems.map(ref => ({ ref })),
    modules: unit.modules.map(ref => ({ ref }))
  })
}

/**
 * A saved pattern as the reference's pattern shape, so it renders through the
 * same `ReferenceEntityCard` pattern view as a book pattern — named, with its
 * loadout — and wears `userMade` there to say it is not one.
 */
export function asReferencePattern(
  pattern: Pick<MechPattern, 'name' | 'systems' | 'modules'>
): RefObjectPattern {
  const { systems, modules } = patternLoadout(pattern)
  return {
    name: pattern.name,
    systems: systems.map(s => ({ name: s.name })),
    modules: modules.map(m => ({ name: m.name }))
  }
}

/**
 * A saved pattern's loadout as the book lists one: a line a part, its copies
 * counted ("Mini Mortar ×2"), for the loadout Ledger and its totals.
 */
export function countedLoadout(pattern: Pick<MechPattern, 'name' | 'systems' | 'modules'>): {
  name: string
  systems: { name: string; count: number }[]
  modules: { name: string; count: number }[]
} {
  const counted = (parts: readonly RefEntity[]) => {
    const lines = new Map<string, number>()
    for (const part of parts) lines.set(part.name, (lines.get(part.name) ?? 0) + 1)
    return [...lines].map(([name, count]) => ({ name, count }))
  }
  const { systems, modules } = patternLoadout(pattern)
  return { name: pattern.name, systems: counted(systems), modules: counted(modules) }
}

/** The chassis a pattern is built on, or null for a slug the reference lacks. */
export function patternChassis(pattern: Pick<MechPattern, 'chassisRef'>): RefChassis | null {
  return resolveChassisRef(pattern.chassisRef)
}
