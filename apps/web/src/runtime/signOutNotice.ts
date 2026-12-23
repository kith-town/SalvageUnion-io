/**
 * signOutNotice — what a player who has just signed out must still read, in the
 * document's one toaster (`toast.ts`), until they close it.
 *
 * Signing out takes them home, and a page change is a whole page load once a new
 * build is live (`lib/sw/softUpdate.ts`): the notice is marked for the page that
 * comes next, which says it again (`main.tsx`).
 */

import { toast } from '../components/containers/toast'
import { appPath } from '../lib/appBase'
import { signedIn } from '../lib/auth/session'
import { buildAccountCopy } from '../messages/build-account'

/** Signed out here, but the browser's copy, or Kith.town's session, is still there. */
const NOTICES = ['signedOutCopyLeft', 'stillOnKith'] as const
export type SignOutNotice = (typeof NOTICES)[number]

const MARK = 'su:sign-out-notice'
/** Past the time a load takes to leave the page: after it, the notice is no news. */
const MARKED_MS = 5_000
/** And for the next page to come, by way of Kith.town, which may have a question to ask. */
const NEWS_MS = 600_000

function unmark(): void {
  try {
    sessionStorage.removeItem(MARK)
  } catch {
    // No storage: nothing was marked.
  }
}

const show = (notice: SignOutNotice) =>
  toast.warning(buildAccountCopy(notice === 'stillOnKith' ? 'stillOnKith' : 'signedOutCopyLeft'), {
    id: 'sign-out',
    duration: Number.POSITIVE_INFINITY,
    closeButton: true,
    stays: true,
    onDismiss: unmark
  })

export function saySignOutNotice(notice: SignOutNotice): void {
  show(notice)
  try {
    sessionStorage.setItem(MARK, `${notice} ${Date.now()}`)
    // Still here: it was read on this page, and is no news to the next.
    setTimeout(unmark, MARKED_MS)
  } catch {
    // No storage: said on this page only.
  }
}

/** The mark as it stands, unless it is old: a trip that ended elsewhere leaves one behind. */
function marked(): { notice: SignOutNotice; setOff: boolean } | undefined {
  try {
    const [name, at, off] = sessionStorage.getItem(MARK)?.split(' ') ?? []
    const notice = NOTICES.find(each => each === name)
    if (notice === undefined || !(Date.now() - Number(at) < NEWS_MS)) return undefined
    return { notice, setOff: off === 'off' }
  } catch {
    // No storage: nothing was marked.
    return undefined
  }
}

/** The notice still owed, if any: the page the trip to Kith.town ends on takes it away. */
export const owedSignOutNotice = (): SignOutNotice | undefined => marked()?.notice

/**
 * Signed out here, and on the way to Kith.town: what the next page is to say. Once
 * `setOff`, only a page come back to, not the one the trip ends on.
 */
export function markSignOutNotice(notice: SignOutNotice, setOff = false): void {
  try {
    sessionStorage.setItem(MARK, `${notice} ${Date.now()} ${setOff ? 'off' : ''}`)
  } catch {
    // No storage: said on this page only.
  }
}

/** Whether this page was reloaded or come back to, rather than arrived at. */
const cameBack = () => {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  return entry !== undefined && entry.type !== 'navigate'
}

/**
 * As a page loads: the notice the last one had no time to show. Not one from a tab
 * restored later, nor to a player who has signed in again since. The sign-out page says
 * nothing: reloaded, it sets off again, and still owes it (`goByKith`). `restored` is a
 * page Back brought as it was.
 */
export function saySignOutNoticeAgain(restored = false): void {
  if (window.location.pathname === appPath('/sign-out')) return
  const mark = marked()
  // Arrived, so by way of Kith.town, whose session is over. It had answered as the page set
  // off. Its page may ask first, and whoever goes back from it chose to stay signed in there.
  if (
    mark === undefined ||
    (mark.notice === 'stillOnKith' && mark.setOff && !restored && !cameBack())
  ) {
    unmark()
    return
  }
  // This browser's own record of who is signed in is not written yet as a page loads. Marked
  // until it has stood here a while: the player may go on to another page at once.
  void signedIn().then(someone => {
    if (someone) unmark()
    else saySignOutNotice(mark.notice)
  })
}
