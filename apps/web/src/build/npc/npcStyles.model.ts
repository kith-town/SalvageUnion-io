/**
 * The NPC designer's static geometry and type, as style
 * objects (ADR-046). Responsive rules — the step strip and the
 * phone preview — are classes in `styles/npc.css`, because a style object has
 * no media query.
 */

import type { CSSProperties } from 'react'
import { capsLabel, tokens } from '../../components/index'

export const PAGE = {
  backgroundColor: tokens.themed.wkBg,
  minHeight: '100%',
  paddingBottom: tokens.space[48]
} satisfies CSSProperties

/** The board's `Grid` (26rem items, a 32px gap): two columns where there is room, one where not. */
export const COLUMNS = {
  alignItems: 'start',
  margin: '0 auto',
  maxWidth: '80rem',
  padding: `${tokens.space[24]} ${tokens.space[16]} 0`
} satisfies CSSProperties

export const COLUMN = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  minWidth: 0
} satisfies CSSProperties

/** Condensed caps over a field or a region ("LIVE PREVIEW · …", "TEMPLATE"). */
export const CAPS = {
  color: tokens.themed.ink,
  margin: 0
} satisfies CSSProperties
/** The caps label those regions wear (`capsLabel`). */
export const CAPS_LABEL = capsLabel({ size: 'badge' })

/** The eyebrow's caps, a step up the ladder and snug as the label. */
export const EYEBROW_LABEL = capsLabel({ size: 'caption', tracking: 'snug' })

/** The band's eyebrow on a chapter colour that carries paper text. */
export const EYEBROW = {
  ...CAPS,
  color: tokens.color.paper,
  fontSize: tokens.fontSize.caption
} satisfies CSSProperties

/** The pencil look of a field the player writes (ruleset §1, the edit field). */
export const PENCIL = { borderStyle: 'dashed' } satisfies CSSProperties

export const ROW = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[12]
} satisfies CSSProperties

export const LIST = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

/** A dashed note: the rule, said once where the player is about to make something. */
export const NOTE = {
  borderColor: tokens.themed.ink,
  borderStyle: 'dashed',
  borderWidth: tokens.borderWidth.chrome,
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  margin: 0,
  padding: tokens.space[12]
} satisfies CSSProperties

export const HINT = {
  color: tokens.themed.ink2,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.caption,
  margin: 0
} satisfies CSSProperties

/** The name field: the one page a template opens onto focuses it (WizShell's `focusId`, r6 B3). */
export const NPC_NAME_ID = 'npc-name'

/** The phone modal's body: the gutter and rhythm the wide column gets from the page. */
export const MODAL_BODY = {
  ...COLUMN,
  padding: tokens.space[20]
} satisfies CSSProperties

export const FIELD_ROW = {
  alignItems: 'stretch',
  display: 'flex',
  gap: tokens.space[8]
} satisfies CSSProperties

/**
 * The breakpoint the NPC designer's two columns start at (`styles/npc.css`).
 * Below it the crew slot form opens in a full-height modal (§5).
 */
export const WIDE_QUERY = tokens.widthAtLeast('md')
