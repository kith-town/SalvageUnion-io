/**
 * The Union bar's account controls on the SRD, which has no backend: who is
 * signed in comes from the account hint the app leaves on this origin
 * (`src/lib/accountHint`).
 *
 * The page is served signed out — one HTML for every reader, so no cache ever
 * holds anyone's name. The client entry reads the hint once per load and marks
 * the document (`accountState.ts`); the stylesheet then hides Sign in, and the account islands
 * (`data-when="signed-in"`) mount the shared `AccountMenu`. Signed out, they
 * never mount, so a reader who never signed in loads no React for them.
 */

import { appPath } from './appBase'

/** Where Sign in goes: the app starts Discord's round trip (`/sign-in`). */
export const SIGN_IN_HREF = appPath('/sign-in')

/** Your account: the app's page, at the site's root. */
export const ACCOUNT_HREF = appPath('/account/')

/** The app ends the session, then comes back to `page` (`/sign-out`). */
export function signOutHref(page: string): string {
  return `${appPath('/sign-out?to=')}${encodeURIComponent(page)}`
}
