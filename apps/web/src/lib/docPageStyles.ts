/**
 * The style objects the reference site's plain document pages share — `/about`, `/api`,
 * `/changelog`, `/bot` and its two policies: a page column under
 * the `ChapterBand`, a reading column, prose at the reading size, inline code.
 *
 * Style objects over `tokens.ts`, not classes, because none of these has a
 * stateful or responsive variant (ADR-046). A part that does
 * — a hover, a breakpoint — is a `su-*` class in `styles/pages.css`.
 */

import type { CSSProperties } from 'react'
import { borderWidth, fontSize, radius, space, themed, weight } from '../design/tokens'

/** The page column: fills `<main>`, the band on top; the body's foot is the room over the footer. */
export const DOC_PAGE = {
  display: 'flex',
  flex: 1,
  flexDirection: 'column',
  width: '100%'
} satisfies CSSProperties

/** The reading column inside the page body — 48rem (the policies), 64rem, or
 *  the page's whole measure (a list of results) — on the page's one gutter,
 *  as a guide's prose column is. */
export function docMeasure(maxWidth: '48rem' | '64rem' | 'full', gap: string): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    gap,
    maxWidth: maxWidth === 'full' ? 'none' : maxWidth,
    paddingTop: space[8],
    width: '100%'
  }
}

/** Body prose at the reading size. */
export const PROSE = { fontSize: fontSize.readout, lineHeight: 1.6 } satisfies CSSProperties

/** A column of prose blocks. */
export function proseColumn(gap: string): CSSProperties {
  return { ...PROSE, display: 'flex', flexDirection: 'column', gap }
}

/** A section's prose column, its blocks 12px apart (a `DocPanel`'s body too). */
export const PROSE_12 = proseColumn(space[12])

/** A bulleted list, its items a column. */
export function bulletList(gap: string, indent: 'padding' | 'margin'): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    gap,
    listStyleType: 'disc',
    ...(indent === 'padding' ? { paddingLeft: space[20] } : { marginLeft: space[20] })
  }
}

/** Inline code on the page ground (`onPaper` for code inside a ground-coloured block). */
export function inlineCode(onPaper = false): CSSProperties {
  return {
    backgroundColor: onPaper ? themed.surface : themed.wkBg,
    borderRadius: radius.card,
    // A long path breaks rather than pushing a phone-width page sideways.
    overflowWrap: 'anywhere',
    paddingBlock: space[2],
    paddingInline: space[4]
  }
}

/** The "last updated" stamp and small print of the policies, in `wkMuted`:
 *  12px text needs 4.5:1, which `ink60` misses on the page ground. */
export const SMALL_PRINT = {
  color: themed.wkMuted, // design-tokens-ignore(muted-note): the policies' small print
  fontSize: fontSize.chip,
  lineHeight: 'calc(1 / 0.75)'
} satisfies CSSProperties

/** A bold prose link (`InlineRef`). */
export const BOLD = { fontWeight: weight.bold } satisfies CSSProperties

/** Bold text that may break anywhere: a long path, URL or command as typed,
 *  which would otherwise push a phone-width page sideways. Never in caps. */
export const BREAKABLE_BOLD = { ...BOLD, overflowWrap: 'anywhere' } satisfies CSSProperties

export const ITALIC = { fontStyle: 'italic' } satisfies CSSProperties

/** A tip or aside: a framed callout on the page ground — a full chrome-weight
 *  ink frame, never a left rail (ruleset §3.10). */
export const ASIDE = {
  backgroundColor: themed.wkBg,
  borderColor: themed.ink,
  borderRadius: radius.card,
  borderStyle: 'solid',
  borderWidth: borderWidth.chrome,
  paddingBlock: space[12],
  paddingInline: space[16]
} satisfies CSSProperties
