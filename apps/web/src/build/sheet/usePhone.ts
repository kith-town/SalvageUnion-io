import { useMediaQuery } from '../../lib/useMediaQuery'
import { usePrinting } from './printing.model'

/** Where the shared sheet layout (kithtown's `st-sheet halves`) sets its halves side by side. */
const SIDE_BY_SIDE = '(width >= 60rem)' // design-tokens-ignore(raw-breakpoint): the kit's own step

/**
 * Whether a sheet is one column here, on a phone or a tablet: its numbers are one
 * row under the tabs, and what it does stands first on the page. Never on paper.
 */
export function usePhone(): boolean {
  const wide = useMediaQuery(SIDE_BY_SIDE, true)
  const printing = usePrinting()
  return !wide && !printing
}
