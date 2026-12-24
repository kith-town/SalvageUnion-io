import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

/**
 * Where a Live Sheet's header strip is drawn: the shared sheet layout's stats
 * row (`st-sheet`'s `stats` slot, `LiveSheet`), so the kit folds it into the
 * sticky bar once it scrolls away. Null everywhere else (a companion's own
 * strip inside its card, a preview), where the strip stays in place.
 */
export const StripSlot = createContext<HTMLElement | null>(null)

/** The sheet's stats slot, or null where the strip stays where it is rendered. */
export const useStripSlot = (): HTMLElement | null => useContext(StripSlot)

/**
 * Who the unit is, beside its art at the head of the strip: a Live Sheet's
 * class, chassis or type, its pattern and its Game (`LiveSheet` gives it, the
 * unit's own body draws the strip). Null everywhere else.
 */
export const StripWho = createContext<ReactNode>(null)

/**
 * On a sheet of one column (`usePhone`), what the strip draws: `counters`, its
 * live numbers alone, in the row that stays under the tabs; `marks`, those and
 * the rest of it as lines on the page. Null where the strip is drawn whole.
 */
export const StripPhone = createContext<'counters' | 'marks' | null>(null)
