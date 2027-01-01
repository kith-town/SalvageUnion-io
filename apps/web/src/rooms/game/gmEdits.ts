import type { GameStore, UnitRow } from './store'

/**
 * Whether what `actor` writes on `unit` is a GM edit: a Mediator of the Game,
 * and a pilot or mech assigned to another of its members (games.md §4).
 */
export function isGmEdit(
  store: GameStore,
  actor: string,
  unit: Pick<UnitRow, 'kind' | 'ownerId'>
): boolean {
  if (unit.kind !== 'pilot' && unit.kind !== 'mech') return false
  if (unit.ownerId === null || unit.ownerId === actor) return false
  return store.member(actor)?.mediator === true && store.member(unit.ownerId) !== null
}
