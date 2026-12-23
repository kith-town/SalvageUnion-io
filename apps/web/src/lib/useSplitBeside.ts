import { useMediaQuery } from './useMediaQuery'

/** Where the kit's `st-campaign` sets a split page's halves side by side. */
const BESIDE = '(width >= 60rem)' // design-tokens-ignore(raw-breakpoint): the kit's own step

/** Whether a split page's side half stands beside the page, rather than over and under it. */
export function useSplitBeside(): boolean {
  return useMediaQuery(BESIDE)
}
