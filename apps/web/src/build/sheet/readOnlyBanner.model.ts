import type { CSSProperties, ReactNode } from 'react'
import { createContext } from 'react'
import { tokens } from '../../components/index'

/**
 * The read-only banner's style object, shared by `SheetView` and
 * `PublicSheet`. Kept out of the component files so they export only
 * components (React Fast Refresh).
 */

/** The caution banner over a sheet the reader cannot edit (public, or a crewmate's). */
export const READ_ONLY_BANNER = {
  backgroundColor: tokens.color.caution,
  borderBottom: `${tokens.borderWidth.pill} solid ${tokens.color.toneInk}`,
  color: tokens.color.toneInk,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  fontWeight: tokens.weight.semibold,
  lineHeight: 'calc(1.25 / 0.875)',
  paddingBlock: tokens.space[8]
} satisfies CSSProperties

/** Its one row: what it says, and what the reader can do about it at the far end. */
export const BANNER_LINE = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: `${tokens.space[8]} ${tokens.space[16]}`,
  justifyContent: 'space-between'
} satisfies CSSProperties

/** Two buttons at that end, kept together. */
export const BANNER_ACTS = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
} satisfies CSSProperties

/**
 * A read-only sheet's banner (a crewmate's, a public one), drawn by `LiveSheet`
 * over its chapter band at every width. The desktop band runs up behind the
 * area rail, so under a banner it stays in the flow (`.su-sheet-lead`):
 * otherwise it covers the banner and takes its clicks.
 */
export const SheetBannerContext = createContext<ReactNode>(null)
