import type { ReactNode } from 'react'
import type { Size } from '../../../styles/sizing'
import { Badge } from '../../atoms/Badge'
import { Stat } from '../../atoms/Stat'
import type { AxisMarker } from './entityCardTone'
import { HomebrewStamp } from './HomebrewStamp'
import { LEGAL_STARTING_PATTERN, LEGAL_STARTING_PATTERN_NOTE } from './legalStartingPattern'

/** A stamp's rung among chips of a Size: its type as a chip's, a rung up. */
const STAMP_RUNG: Record<Size, Size> = { mini: 'compact', compact: 'full', full: 'full' }

/** An entity's head labels (`CardLabels`, `labelChips`). */
export type LabelsProps = {
  /** A parent-provided seal (GRANTS, CHASSIS ABILITY). */
  seal: { label: string; tone: string } | undefined
  /** A caller's note that says more than the kind ("From Veteran", "Crawler crew · Med Bay"). */
  note?: string
  axisMarkers: AxisMarker[]
  legalStartingPattern: boolean
  /** USER-MADE (ruleset §3.9): the HOMEBREW stamp after the others. */
  userMade?: boolean
}

/**
 * The same labels as chips of a head's one strip (`Chips`' marks, C2): beside
 * chips they are chips, at the strip's Size, never a cluster of their own at
 * another (siblings on one line share one Size, ruleset §4.7, R12, as a
 * Compact's note). The seal keeps its stamp and tone, and
 * HOMEBREW its stamp; every other label is a `Stat` cell, the Legal
 * Starting Pattern a label-only one that says the book's words on hover.
 * A stamp's type is a rung up from its chips' (`STAMP_RUNG`); the strip draws
 * it at their height (`.su-chip-lane > .su-badge-stamp`).
 */
export function labelChips(
  { seal, note, axisMarkers, legalStartingPattern, userMade = false }: LabelsProps,
  size: Size
): ReactNode[] {
  return [
    seal && (
      <Badge
        key="seal"
        shape="stamp"
        size={STAMP_RUNG[size]}
        style={seal.tone === 'var(--color-stamp)' ? undefined : { backgroundColor: seal.tone }}
      >
        {seal.label}
      </Badge>
    ),
    note && <Stat key="note" label={note} size={size} />,
    ...axisMarkers.map(marker => (
      <Stat key={`axis:${marker.label}`} label={marker.label} value={marker.value} size={size} />
    )),
    legalStartingPattern && (
      <Stat
        key="legal-starting"
        label={LEGAL_STARTING_PATTERN}
        hoverText={LEGAL_STARTING_PATTERN_NOTE}
        size={size}
      />
    ),
    userMade && <HomebrewStamp key="homebrew" size={STAMP_RUNG[size]} />
  ].filter(Boolean)
}
