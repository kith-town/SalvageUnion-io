/** The conditions a unit's sheet holds (Prone), as chips on its box in Play; they are changed on the sheet. */

import type { CSSProperties } from 'react'
import { Stat } from '../components/index'

/** `row` gives the chips a line of their own; without it they join the one they stand in. */
export function PlayConditions({ items, row }: { items: readonly string[]; row?: CSSProperties }) {
  if (items.length === 0) return null
  const chips = items.map(item => <Stat key={item} label={item} size="mini" state="critical" />)
  return row === undefined ? chips : <div style={row}>{chips}</div>
}
