import type { CSSProperties } from 'react'
import { borderWidth, font, fontSize, radius, space, themed } from '../../design/tokens'
import { capsLabel } from './capsLabel'

/**
 * menuLook — a masthead menu's trigger and rows, the static half (their
 * colours change on hover, open and highlight, so they are
 * `.su-header-menu-trigger` / `.su-header-menu-item`'s, `styles/partials/containers.css`).
 * Shared by `HeaderMenu` (Base UI's menu) and the account menu's own
 * trigger and rows (`MenuParts.tsx`, in the kit's `st-account-menu`), so the
 * bar's menus cannot drift apart.
 */

export const TRIGGER = {
  alignItems: 'center',
  background: 'none',
  border: 'none',
  borderRadius: radius.card,
  cursor: 'pointer',
  display: 'inline-flex',
  flexShrink: 0,
  gap: space[6],
  // The Union bar's one control height (`--su-union-bar-control`), so the
  // account menu matches the search and buttons beside it.
  height: 'var(--su-union-bar-control, auto)',
  padding: `${space[4]} 0`
} satisfies CSSProperties

export const TRIGGER_CAPS = capsLabel({ size: 'lede' })

// No `outline` here: the highlight sets one for forced-colors mode, and an
// inline value would out-rank it.
// No `display` either: until the menu element's script arrives a rule hides the
// rows (`.su-account-menu:not(:defined)`), and an inline value would draw them.
export const ITEM = {
  flexDirection: 'column',
  gap: space[2],
  padding: `${space[8]} ${space[14]}`,
  userSelect: 'none'
} satisfies CSSProperties

export const ITEM_LABEL = {
  fontFamily: font.body,
  fontSize: fontSize.body,
  lineHeight: 1.3,
  overflowWrap: 'anywhere'
} satisfies CSSProperties

export const SEPARATOR = {
  backgroundColor: themed.ink15,
  height: borderWidth.hairline,
  margin: `${space[4]} 0`
} satisfies CSSProperties
