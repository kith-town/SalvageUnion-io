/**
 * `/sign-in-unavailable` — the page `/auth/sign-in` answers with, status 503,
 * where this copy of the site has no Discord client (`worker/routes.ts`).
 * Never linked and never indexed: it stands at the sign-in's own address.
 */

import { SignInUnavailable } from '../../components/SignInUnavailable'
import { pageTitle } from '../../lib/pageTitle'
import { componentsCopy } from '../../messages/components'
import type { PageModule, PageResult } from '../types'

function page(): PageResult {
  return {
    meta: {
      title: pageTitle(componentsCopy('signInUnavailable')),
      description: componentsCopy('signInUnavailableBody'),
      noindex: true
    },
    children: <SignInUnavailable />
  }
}

export const signInUnavailablePage: PageModule = {
  pattern: '/sign-in-unavailable',
  page
}
