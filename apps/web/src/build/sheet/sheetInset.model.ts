/**
 * A linked unit's whole sheet drawn on a tab of its pilot's (`linkedTabs.model.ts`):
 * under the tabs, in the page half, with its own strip, rolls and Undo. The pilot's
 * page keeps the address, the tab's title, the one `<main>` and the area rail's acts,
 * so an inset sheet takes none of them, and it reads as one page (`'whole'`).
 */

import { createContext, useContext } from 'react'

export type SheetInset = {
  /** The page's own Edit is on show and switches this sheet too, so it draws none. */
  hostEdits: boolean
}

export const SheetInsetContext = createContext<SheetInset | null>(null)

/** The pilot's page this sheet is a tab of, or null on a sheet's own page. */
export function useSheetInset(): SheetInset | null {
  return useContext(SheetInsetContext)
}
