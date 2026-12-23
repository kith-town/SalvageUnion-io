/**
 * That Sign out was pressed on a page of the SRD, which has no session to end and sends
 * the player to the app's `/sign-out` (`build/account/AccountHandoff.tsx`). Kith.town ends
 * its own session unasked when this site sends the browser there, so that page must know
 * the press was real: any other site can link to it, and none can write here.
 */

const KEY = 'su:sign-out-pressed'
/** Past a slow load of the page. */
const FRESH_MS = 60_000

export function markSignOutPress(): void {
  try {
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    // No storage: signed out here only.
  }
}

/** It has been acted on, or taken back. */
export function forgetSignOutPress(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // No storage: nothing was marked.
  }
}

export function signOutPressed(): boolean {
  try {
    const at = sessionStorage.getItem(KEY)
    return at !== null && Date.now() - Number(at) < FRESH_MS
  } catch {
    return false
  }
}
