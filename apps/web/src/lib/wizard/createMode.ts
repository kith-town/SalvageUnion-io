/**
 * CreateMode — the /new routes' `mode` search param:
 *   absent    → the guided wizard on its first step (r6 F2)
 *   'guided'  → the guided wizard
 *   'blank'   → the Blank dialog (escape hatch), over the wizard
 *   'pattern' → a mech's patterns, each with its Build With This
 */

export type CreateMode = 'guided' | 'blank' | 'pattern' | undefined

/** Narrow a raw search param onto the CreateMode union (routes' validateSearch). */
export function parseCreateMode(value: unknown): CreateMode {
  return value === 'guided' || value === 'blank' || value === 'pattern' ? value : undefined
}

/**
 * The mode a route draws: as asked, but a mech link naming a book pattern
 * with no mode (a pattern page's Build With This for one past the starting
 * rules) is the pattern screen, where it builds as printed.
 */
export function shownMode(mode: CreateMode, kind: string, bookPattern?: string): CreateMode {
  if (kind !== 'mech' && mode === 'pattern') return undefined
  return mode === undefined && kind === 'mech' && bookPattern !== undefined ? 'pattern' : mode
}
