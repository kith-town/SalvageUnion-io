/**
 * What the shell's Union bar (`./unionBar.ts`) and the app that fills it
 * (`components/shared/UnionBarSlots.tsx`) agree on, in a module with no imports
 * so the app's bundle carries none of the shell's renderer.
 */

/** The bar's slots, by the `data-union-slot` value the app finds them by. */
export const UNION_SLOTS = ['search', 'actions', 'mobile'] as const

export type UnionSlot = (typeof UNION_SLOTS)[number]

/** Marks what stands in a slot until the app fills it. */
export const SLOT_HOLD_ATTRIBUTE = 'data-slot-hold'

/** The selector for one slot. */
export const slotSelector = (slot: UnionSlot): string => `[data-union-slot="${slot}"]`

/**
 * Set on `<html>` while the page draws no Union bar: a link preview's render
 * surface (`/og/…`). The Worker sets it on the shell it serves for those paths,
 * so the bar never flashes there; the app sets it as it routes.
 */
export const BAR_HIDDEN_ATTRIBUTE = 'data-union-bar-hidden'

/** Whether a route (a path inside the app) draws no Union bar. */
export const hidesUnionBar = (path: string): boolean => path.startsWith('/og/')
