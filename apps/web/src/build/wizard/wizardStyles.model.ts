import type { CSSProperties } from 'react'
import { tokens } from '../../components/index'

/**
 * Style objects the wizard steps share. Rules a style object
 * cannot hold (responsive, stateful, child-selector stacks) are in
 * `styles/wizard.css`.
 */

/** The prose/form column a form step sits in (a 48rem measure). */
export const stepColumnStyle = { maxWidth: '48rem' } satisfies CSSProperties

/** A pick step's full-width body. */
export const fullWidthStyle = { width: '100%' } satisfies CSSProperties

/** A small dialog's paper body: copy, fields, then the actions row. */
export const dialogBodyStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[16]
} satisfies CSSProperties

/** The dialog's explanatory line. */
export const dialogNoteStyle = {
  fontSize: tokens.fontSize.body,
  lineHeight: 'calc(1.25 / 0.875)',
  color: tokens.themed.wkMuted,
  fontFamily: tokens.font.body
} satisfies CSSProperties
