import { fontSize } from '../../design/tokens'

/**
 * The name's size on the side half, by how much there is of it: one line at the
 * band's own size, else two of the hero size, else the display size.
 */
export function sideNameSize(title: string): string | undefined {
  const longest = Math.max(...title.split(/\s+/).map(word => word.length))
  if (title.length <= 10) return undefined
  return title.length <= 34 && longest <= 17 ? fontSize.hero : fontSize.displayLg
}
