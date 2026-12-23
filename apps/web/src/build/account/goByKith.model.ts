import { toast } from '../../components/index'
import type { leavingKith } from '../../lib/auth/leavingKith'
import { forgetSignOutPress } from '../../lib/auth/signOutPress'
import { buildAccountCopy } from '../../messages/build-account'
import type { SignOutNotice } from '../../runtime/signOutNotice'
import { markSignOutNotice, owedSignOutNotice, saySignOutNotice } from '../../runtime/signOutNotice'

/**
 * Signed out here: on to `to`, a path on this site, by way of Kith.town, which ends
 * its own session. True once the page is going; false when Kith.town could not be
 * reached, which the player is told, here and on the page after this one.
 *
 * What they must hear is marked before setting off too: a reload stops the trip, and only
 * the next page can say so. With `copyLeft`, their work is still in this browser, which
 * they are told either way.
 */
export async function goByKith(
  leaveKith: NonNullable<ReturnType<typeof leavingKith>>,
  to: string,
  { replace, copyLeft = false }: { replace: boolean; copyLeft?: boolean }
): Promise<boolean> {
  const notice: SignOutNotice =
    copyLeft || owedSignOutNotice() === 'signedOutCopyLeft' ? 'signedOutCopyLeft' : 'stillOnKith'
  // Left before Kith.town answered, for whichever page, its session stands.
  markSignOutNotice(notice)
  forgetSignOutPress()
  // Back brings the page as it was, the last player's unfinished work on it included: loaded
  // afresh it has none, and says what is still owed.
  const restored = (event: PageTransitionEvent) => {
    // Fired as the page first loads too, which may be still to come.
    if (event.persisted) window.location.reload()
  }
  window.addEventListener('pageshow', restored)
  // The page takes no input until it goes: this says why.
  const said = toast(buildAccountCopy('signingOutOfKith'), {
    id: 'sign-out',
    duration: Number.POSITIVE_INFINITY
  })
  const went = await leaveKith(to, {
    replace,
    settingOff: () => markSignOutNotice(notice, true)
  })
  toast.dismiss(said)
  if (went === 'left') return true
  window.removeEventListener('pageshow', restored)
  saySignOutNotice(notice)
  return false
}
