/**
 * SignInToBuild — what a signed-out visitor sees where building would be.
 *
 * Signed out, the app is read-only
 * ([ADR-034](../../../../../docs/ARCHITECTURE.md#decisions) decision 1, as
 * amended): every pilot, mech and crawler lives in an account, so there is
 * nothing to build into without one. The Roster and the three `/…/new` routes
 * render this in place of their create affordances, so a visitor meets the
 * sign-in rather than a wizard whose last step would be refused.
 */

import type { CSSProperties, ReactNode } from 'react'
import { ChapterBand, Text, tokens } from '../../components/index'
import { buildAccountCopy } from '../../messages/build-account'
import { SignInControl } from './SignInControl'

/** The column under the band; the band's notch starts where it does. */
const MEASURE = '36rem'

/** The band runs the full width of the route's `<main>`; the content centres under it. */
const COLUMN = {
  alignItems: 'flex-start',
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[20],
  marginInline: 'auto',
  maxWidth: MEASURE,
  padding: `${tokens.space[32]} ${tokens.space[16]}`,
  width: '100%'
} satisfies CSSProperties

type SignInToBuildProps = {
  /** The heading: what the visitor came here to do. */
  title: string
  /** Where the round trip of signing in lands (`SignInControl`'s `redirectTo`); unset, the site root. */
  redirectTo?: string
  /** What signing in gives here; unset, the units' line (an NPC's wall names NPCs, r6 F9). */
  body?: string
  /** Another way on that needs no account, under the button. */
  children?: ReactNode
}

export function SignInToBuild({ title, redirectTo, body, children }: SignInToBuildProps) {
  return (
    <section aria-label={title}>
      <ChapterBand tone="build" measure={MEASURE}>
        {title}
      </ChapterBand>
      <div style={COLUMN}>
        <Text variant="body">{body ?? buildAccountCopy('buildAndRunYourSalvage')}</Text>
        <SignInControl size="full" redirectTo={redirectTo} />
        {children}
      </div>
    </section>
  )
}
