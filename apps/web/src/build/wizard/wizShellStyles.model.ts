import type { CSSProperties } from 'react'
import { capsLabel, tokens } from '../../components/index'

/** `WizShell`'s own style objects: the step and its action bar. */

/** Full width on a phone, its own width from sm (`.su-wiz-pill-cta`). */
export const ctaStyle = { borderRadius: tokens.radius.card } satisfies CSSProperties

/** Locked: hollow, at full opacity though disabled. */
export const ctaLockedStyle = {
  ...ctaStyle,
  backgroundColor: 'transparent',
  borderColor: tokens.themed.ink35,
  borderStyle: 'solid',
  borderWidth: tokens.borderWidth.pill,
  boxShadow: 'none',
  color: tokens.themed.ink2,
  fontWeight: tokens.weight.normal,
  opacity: 1
} satisfies CSSProperties

/** The title, in `.su-entity-compact__title`'s face. */
export const stepTitleStyle = {
  fontWeight: tokens.weight.extrabold,
  lineHeight: 1.05,
  color: tokens.themed.ink,
  margin: `0 0 ${tokens.space[12]}`,
  minWidth: 0,
  width: 'fit-content',
  maxWidth: '100%',
  overflowWrap: 'break-word'
} satisfies CSSProperties
export const stepTitleCaps = capsLabel({ size: 'title', weight: 'inherit' })

/**
 * The step's body, a plain block on the page (`.su-wiz-step-body`, wizard.css).
 */
export const STEP_BODY = 'su-wiz-step-body'

/** The gate's reason (`footerNote`) under the step's content, ruled off from it. */
export const stepNoteStyle = {
  borderTop: `${tokens.borderWidth.hairline} solid ${tokens.themed.ink15}`,
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  fontWeight: tokens.weight.semibold,
  margin: `${tokens.space[20]} 0 0`,
  paddingTop: tokens.space[12]
} satisfies CSSProperties

/** The Review step's keep-as-a-file row, ruled off under the build. */
export const keepRowStyle = {
  borderBottom: `${tokens.borderWidth.hairline} solid ${tokens.themed.ink15}`,
  margin: `0 0 ${tokens.space[16]}`,
  paddingBottom: tokens.space[12]
} satisfies CSSProperties

/** The line under a step's title (signed out: saving needs a sign-in). */
export const tryNoteStyle = {
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  margin: `0 0 ${tokens.space[12]}`
} satisfies CSSProperties

/** Back from sign-in, one line over the bar, centred as the prompt is. */
export const signedInStyle = {
  ...tryNoteStyle,
  alignSelf: 'stretch',
  margin: 0,
  padding: `${tokens.space[8]} ${tokens.space[12]}`,
  textAlign: 'center'
} satisfies CSSProperties

/** The action bar's prompt: one line over the bar, the footer's width. */
export const promptStyle = {
  alignSelf: 'stretch',
  borderBottom: `${tokens.borderWidth.hairline} solid ${tokens.themed.ink15}`,
  justifyContent: 'center'
} satisfies CSSProperties
