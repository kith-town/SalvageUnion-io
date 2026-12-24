import { fontSize } from '../../design/tokens'

/** The longest word, in capitals, that fits the side half's 20rem at the page title's own size, and at the display rung. */
const FITS_PAGE = 13
const FITS_DISPLAY = 17

/**
 * A page's name is one size on every page (`--su-page-name`: 44px, 32px on a
 * phone) and wraps between its words. Only a word too long for the side half
 * takes a lower rung, the first that fits it whole; under the last, the title
 * rung, a run too long for any line wraps.
 */
export function sideNameSize(title: string): string | undefined {
  const longest = Math.max(...title.split(/[\s-]+/).map(word => word.length))
  if (longest <= FITS_PAGE) return undefined
  const rung = longest <= FITS_DISPLAY ? fontSize.displayLg : fontSize.title
  return `min(var(--su-page-name), ${rung})`
}
