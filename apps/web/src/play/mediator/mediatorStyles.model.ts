/**
 * The Mediator's shared text styles (play.md §10): the muted copy and the
 * lined-up numbers inside the propose dock and the proposals list; the note
 * lines and control rows of the Opposition's boxes and the seats.
 *
 * Style objects over `tokens` only: no stylesheet class (ADR-046).
 */

import type { CSSProperties } from 'react'
import { tokens } from '../../components/index'

const { font, fontSize, themed } = tokens

/** Body copy inside a box. */
const BODY = {
  margin: 0,
  fontFamily: font.body,
  fontSize: fontSize.caption,
  lineHeight: 1.45,
  color: themed.ink
} satisfies CSSProperties

export const MUTED = { ...BODY, color: themed.ink75 } satisfies CSSProperties

/** Numbers line up. */
export const NUMBERS = { fontVariantNumeric: 'tabular-nums' } satisfies CSSProperties

/** A line of the Opposition's and the seats' notes. */
export const NOTE = {
  color: themed.ink,
  fontFamily: font.body,
  fontSize: fontSize.chip,
  margin: 0
} satisfies CSSProperties

export const NOTE_MUTED = { ...NOTE, color: themed.ink75 } satisfies CSSProperties

export const STRONG = { fontWeight: tokens.weight.bold } satisfies CSSProperties

/** A row of small controls. */
export const CONTROLS = {
  alignItems: 'center',
  display: 'flex',
  gap: tokens.space[4]
} satisfies CSSProperties
