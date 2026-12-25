import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { toast } from '../../components/index'
import { appPath } from '../../lib/appBase'
import { signOut } from '../../lib/auth/session'
import { captureException } from '../../lib/observability'
import { buildAccountCopy } from '../../messages/build-account'
import { forgetUnsaved } from '../../replica/unsaved'
import { markSignOutNotice, saySignOutNotice } from '../../runtime/signOutNotice'
import { leavePage } from './leavePage.model'

/**
 * Sign out — the one sign-out, for every control that offers it
 * (`AccountMenu`, `SignInControl`, the `/sign-out` route the SRD's menu opens).
 *
 * The kit's `signOutHere` over what this browser keeps (`keptHere.model.ts`): edits
 * still waiting are sent, the player is asked about any that could not be and
 * about unfinished drafts, the session ends, and only then does the browser's
 * copy go. `ReplicaSync` drops the rows this tab held. Loaded on the press.
 *
 * Resolves true once the session is over or the player chose to stay; false
 * when it failed, which a toast says, so the page must stay to show it. `accountGone` asks nothing: there is no account
 * left to save to, and its sessions ended with it, so a failed request here
 * stops nothing.
 *
 * Signed out, the player goes home: the page they left (Settings, a Game) has
 * nothing to show them. With `back`, a page of this site, this one is only a stop on
 * the way there (`SignOutHandoff`): it goes on to `back`, or home where there is
 * something to read. Either way it leaves the history. Kith.town and its other sites
 * stay signed in (Jrvs, Dec 23).
 */
export function useSignOut({
  accountGone = false,
  back
}: {
  accountGone?: boolean
  back?: string
} = {}): () => Promise<boolean> {
  // Probed: a component test may have no router.
  const router = useRouter({ warn: false })
  return useCallback(async () => {
    let ended = accountGone
    let copyLeft = false
    try {
      const [{ signOutHere }, { keptForNobody, keptHere }] = await Promise.all([
        import('kithtown/ui/sign-out'),
        import('./keptHere.model')
      ])
      const answer = await signOutHere({
        kept: accountGone ? keptForNobody() : keptHere(),
        // The kit counts an unsaved wiki page itself.
        ...(accountGone ? { ask: async () => true } : {}),
        end: async signal => {
          // Not waited for: a stalled request would hold up the removal.
          if (accountGone) void signOut(AbortSignal.timeout(15_000)).catch(captureException)
          else await signOut(signal)
          ended = true
        }
      })
      if (answer === 'stayed') {
        if (back !== undefined) window.location.replace(back)
        return true
      }
    } catch (err: unknown) {
      captureException(err)
      if (!ended) {
        toast.error(buildAccountCopy('notSignedOut'))
        // The page passed through has nothing to say it on.
        if (back !== undefined) void router?.navigate({ to: '/', replace: true })
        return false
      }
      copyLeft = true
    }
    forgetUnsaved()
    const goHomeHere = () => {
      void router?.navigate({ to: '/', replace: back !== undefined })
      if (copyLeft) saySignOutNotice('signedOutCopyLeft')
    }
    // Said by the page they go to, or here where there is no telling that one.
    if (copyLeft && !markSignOutNotice('signedOutCopyLeft')) goHomeHere()
    else
      leavePage(
        copyLeft || back === undefined ? appPath('/') : back,
        back !== undefined,
        goHomeHere
      )
    return !copyLeft
  }, [router, accountGone, back])
}
