import { fontSize } from '../../design/tokens'

/** The side half's width, and the widest a word's capitals run on average. */
const HALF_REM = 20
const CAPITAL_EM = 0.58
/** No name is drawn under this (`--text-title`). */
const LEAST_REM = Number.parseFloat(fontSize.title)

/**
 * The name's size on the side half, by how much there is of it: one line at the
 * band's own size, else two of the hero size, else the display size. A long
 * word takes a smaller size sooner, since it never breaks: over 17 letters, the size
 * that fits it whole, down to the body's title size, where a run too long for any
 * line wraps.
 */
export function sideNameSize(title: string): string | undefined {
  const longest = Math.max(...title.split(/[\s-]+/).map(word => word.length))
  if (title.length <= 10 && longest <= 8) return undefined
  if (longest > 17) return `${Math.max(LEAST_REM, HALF_REM / (CAPITAL_EM * longest)).toFixed(3)}rem`
  return title.length <= 34 && longest <= 14 ? fontSize.hero : fontSize.displayLg
}
