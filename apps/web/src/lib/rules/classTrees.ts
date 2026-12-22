/**
 * The trees a pilot's class leaves open (Core Book p.224): a Core class its
 * own, a Hybrid its four (the two it borrows, its own, its Legendary), and the
 * trees of the Core class it came from closed to new picks, though every
 * Ability learned there is kept. A reason said on the sheet, never a gate.
 */

import { SalvageUnionReference } from 'salvageunion-reference'
import {
  liveAdvancementDataset,
  originsForHybrid,
  resolveAdvancementTrees
} from 'salvageunion-reference/rules'
import { resolveClass } from '../classRef'

/** The trees the class may learn from, or null where the class does not resolve. */
export function openTrees(classRef: string | undefined): ReadonlySet<string> | null {
  const cls = classRef ? resolveClass(classRef) : undefined
  if (cls === undefined) return null
  return new Set(resolveAdvancementTrees(liveAdvancementDataset(), undefined, cls.name).open)
}

/** Whether the class can no longer (or never could) learn from the ability's tree. */
export function inClosedTree(classRef: string | undefined, slug: string): boolean {
  const open = openTrees(classRef)
  const tree = SalvageUnionReference.Abilities.getBySlug(slug)?.tree
  return open !== null && tree !== undefined && !open.has(tree)
}

/**
 * The Core class a Hybrid pilot came from: the one recorded, else the one its
 * abilities settle. An ability from a tree only one parent has (never one the
 * Hybrid lends) settles it; with none, or both parents', it stays unknown and
 * nothing is guessed.
 */
export function hybridOrigin(pilot: {
  classRef: string
  originClassRef?: string | undefined
  abilities: readonly string[]
}): string | undefined {
  if (pilot.originClassRef !== undefined) return resolveClass(pilot.originClassRef)?.name
  const cls = resolveClass(pilot.classRef)
  if (cls === undefined) return undefined
  const data = liveAdvancementDataset()
  const learned = new Set<string | undefined>(
    pilot.abilities.map(slug => SalvageUnionReference.Abilities.getBySlug(slug)?.tree)
  )
  const from = originsForHybrid(data, cls.name).filter(origin =>
    resolveAdvancementTrees(data, origin, cls.name).sealed.some(tree => learned.has(tree))
  )
  return from.length === 1 ? from[0] : undefined
}
