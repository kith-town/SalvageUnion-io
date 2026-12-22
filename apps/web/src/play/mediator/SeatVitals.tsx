/**
 * SeatVitals — everyone's vitals in a line each, held at the top of the
 * Mediator's Table while a fight runs (`.su-play-vitals`, `mediator.css`): the
 * initiative tracker pushes the seats below the fold there, and what a hit
 * leaves is what the Mediator reads next. From `lg` only: a phone's Table has
 * the whole screen. It reads; the seats under it are where a hit is proposed.
 */

import type { CSSProperties } from 'react'
import { tokens } from '../../components/index'
import { mediatorCopy } from '../../messages/play-mediator'
import type { MediatorSeat } from './mediatorTable.model'

const LINE = {
  alignItems: 'baseline',
  display: 'flex',
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  gap: tokens.space[8],
  padding: `${tokens.space[2]} ${tokens.space[4]}`
} satisfies CSSProperties

const NAME = {
  flex: '1 1 0%',
  fontWeight: tokens.weight.bold,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
} satisfies CSSProperties

const FIGURE = {
  flexShrink: 0,
  fontVariantNumeric: 'tabular-nums',
  whiteSpace: 'nowrap'
} satisfies CSSProperties

const FLAGGED = { ...FIGURE, fontWeight: tokens.weight.bold } satisfies CSSProperties

/** What a hit or a push moves; the seat has the rest. */
const READ = new Set(['HP', 'SP', 'Heat'])

export function SeatVitals({
  seats,
  upNow
}: {
  seats: readonly MediatorSeat[]
  /** The Pilot whose turn it is. */
  upNow: string | null
}) {
  if (seats.length === 0) return null
  return (
    <ul className="su-play-vitals" aria-label={mediatorCopy('vitalsAtAGlance')}>
      {seats.map(seat => (
        <li key={seat.pilotId} style={LINE}>
          <span style={NAME} title={seat.name}>
            {seat.name}
            {upNow === seat.pilotId && ` · ${mediatorCopy('upNow')}`}
          </span>
          {seat.vitals
            .filter(v => v.attention || READ.has(v.label))
            .map(v => (
              <span key={v.label} style={v.attention ? FLAGGED : FIGURE}>
                {v.attention && '▲ '}
                {v.label}
                {v.value !== null && ` ${v.value}`}
              </span>
            ))}
        </li>
      ))}
    </ul>
  )
}
