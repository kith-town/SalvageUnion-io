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

import type { ReactNode } from 'react'
import { SplitPage } from '../../components/app'
import { Text } from '../../components/index'
import { buildAccountCopy } from '../../messages/build-account'
import { SignInControl } from './SignInControl'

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
    <SplitPage tone="build" name={title} sideLabel={title}>
      <div className="su-split-page__ask">
        <Text variant="body">{body ?? buildAccountCopy('buildAndRunYourSalvage')}</Text>
        <SignInControl size="full" redirectTo={redirectTo} />
        {children}
      </div>
    </SplitPage>
  )
}
