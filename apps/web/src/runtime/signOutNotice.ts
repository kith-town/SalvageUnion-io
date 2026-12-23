/**
 * signOutNotice — what a player who has just signed out must still read, in the
 * document's one toaster (`toast.ts`), until they close it: their work could not be
 * removed from this browser, or the next Sign in here may open their account again.
 *
 * Signing out takes them home, and a page change is a whole page load once a new
 * build is live (`lib/sw/softUpdate.ts`): the notice is marked for the page that
 * comes next, which says it again (`main.tsx`; on a reference page, `islands.client.ts`).
 */

import { toast } from '../components/containers/toast'
import { appPath } from '../lib/appBase'
import { signedIn } from '../lib/auth/session'
import { buildAccountCopy } from '../messages/build-account'

const NOTICES = ['signedOutCopyLeft', 'signOutNotNoted'] as const
export type SignOutNotice = (typeof NOTICES)[number]

const MARK = 'su:sign-out-notice'
/** Past the time a load takes to leave the page: after it, the notice is no news. */
const MARKED_MS = 5_000
/** And for the next page to come. */
const NEWS_MS = 600_000

/** The wait before a notice said here is no news to the next page. */
let reading: ReturnType<typeof setTimeout> | undefined

export function unmarkSignOutNotice(): void {
  try {
    sessionStorage.removeItem(MARK)
  } catch {
    // No storage: nothing was marked.
  }
}

/** For the next page to say (`saySignOutNoticeAgain`), however long it takes to come. */
export function markSignOutNotice(notice: SignOutNotice): boolean {
  clearTimeout(reading)
  try {
    sessionStorage.setItem(MARK, `${notice} ${Date.now()}`)
    return true
  } catch {
    // No storage: there is nothing to tell the next page with.
    return false
  }
}

export function saySignOutNotice(notice: SignOutNotice): void {
  toast.warning(
    buildAccountCopy(notice === 'signOutNotNoted' ? 'signOutNotNoted' : 'signedOutCopyLeft'),
    {
      id: 'sign-out',
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      stays: true,
      onDismiss: unmarkSignOutNotice
    }
  )
  // Still here after a while: it was read on this page, and is no news to the next.
  if (markSignOutNotice(notice)) reading = setTimeout(unmarkSignOutNotice, MARKED_MS)
}

/** The notice marked, if lately: a tab restored later has nothing to say. */
export function owedSignOutNotice(): SignOutNotice | undefined {
  try {
    const [name, at] = sessionStorage.getItem(MARK)?.split(' ') ?? []
    return Date.now() - Number(at) < NEWS_MS ? NOTICES.find(each => each === name) : undefined
  } catch {
    return undefined
  }
}

/**
 * As a page loads: the notice the last one had no time to show. Not to a player who
 * has signed in again since, nor on `/sign-out`, which is passed through and passes it on
 * (`SignOutHandoff`).
 */
export function saySignOutNoticeAgain(): void {
  if (window.location.pathname.startsWith(appPath('/sign-out'))) return
  const notice = owedSignOutNotice()
  if (notice === undefined) {
    unmarkSignOutNotice()
    return
  }
  // This browser's own record of who is signed in is not written yet as a page loads. Marked
  // until it has stood here a while: the player may go on to another page at once.
  void signedIn().then(someone => {
    if (someone) unmarkSignOutNotice()
    else saySignOutNotice(notice)
  })
}
