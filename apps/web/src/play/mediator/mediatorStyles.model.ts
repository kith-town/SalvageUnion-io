/**
 * The Mediator's shared text styles (play.md §1): the muted copy and the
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
