import type { CSSProperties } from 'react'
import { borderWidth, font, fontSize, radius, space, themed, weight } from '../../design/tokens'

/** VitalGauge's compact-form style objects (one row of pips under a caption). */

export const TABULAR = { fontVariantNumeric: 'tabular-nums' } satisfies CSSProperties

export const C_READOUT = {
  display: 'flex',
  minWidth: 0,
  flex: 1,
  flexDirection: 'column',
  gap: space[4]
} satisfies CSSProperties
/** A live gauge's: room under its large number. */
export const C_READOUT_LIVE = { ...C_READOUT, gap: space[8] } satisfies CSSProperties
export const C_HEAD = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: space[8]
} satisfies CSSProperties
export const C_LABEL = { flexShrink: 0, lineHeight: 1 } satisfies CSSProperties
export const C_VALUE = {
  ...TABULAR,
  flexShrink: 0,
  whiteSpace: 'nowrap',
  fontFamily: font.cond,
  fontSize: fontSize.body,
  fontWeight: weight.bold,
  lineHeight: 1
} satisfies CSSProperties
/** A live gauge's value: the number large, its max small beside it (§2.1). */
export const C_VALUE_LIVE = {
  ...C_VALUE,
  fontSize: fontSize.title,
  fontWeight: weight.extrabold
} satisfies CSSProperties
export const C_MAX_LIVE = {
  color: themed.ink75,
  fontSize: fontSize.body,
  fontWeight: weight.bold
} satisfies CSSProperties
export const C_ROWS = {
  display: 'flex',
  minWidth: 0,
  flexDirection: 'column',
  gap: space[2]
} satisfies CSSProperties
/** The gap between two pips, px: a pip's width is what the row's gaps leave. */
export const C_GAP = 2
export const C_ROW = {
  display: 'flex',
  minWidth: 0,
  gap: `${C_GAP}px`
} satisfies CSSProperties
export const C_PIP = {
  height: '10px',
  minWidth: 0,
  flexShrink: 0,
  borderRadius: radius.badge,
  borderStyle: 'solid',
  borderWidth: borderWidth.hairline
} satisfies CSSProperties
export const C_SHELL = {
  display: 'flex',
  width: '100%',
  alignItems: 'center',
  gap: space[8]
} satisfies CSSProperties

/** The compact rung's − / + pair: one Compact square each, a hairline apart. */
export const STEPPERS = {
  display: 'inline-flex',
  flexShrink: 0,
  gap: space[4]
} satisfies CSSProperties
export const STEP = {
  height: 'var(--size-compact)',
  width: 'var(--size-compact)'
} satisfies CSSProperties
