import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { toast } from '../../components/index'
import { appPath } from '../../lib/appBase'
import { leavingKith } from '../../lib/auth/leavingKith'
import { signOut } from '../../lib/auth/session'
import { captureException } from '../../lib/observability'
import { buildAccountCopy } from '../../messages/build-account'
import { forgetUnsaved } from '../../replica/unsaved'
import { markSignOutNotice, saySignOutNotice } from '../../runtime/signOutNotice'
import { goByKith } from './goByKith.model'

/** A page of this site as its path, which Kith.town sends a player back to. */
export const pathOf = (href: string): string => {
  const { pathname, search, hash } = new URL(href)
  return `${pathname}${search}${hash}`
}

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
 * nothing to show them. They go by way of Kith.town, which ends the session its
 * sign-in left in this browser (`leavingKith`), or stay to read that it could not
 * be reached. With `back`, a page of this site, this one is only a stop on the way
 * there (`SignOutHandoff`): it goes on to `back`, also by way of Kith.town, or home
 * where there is something to read. Either way it leaves the history.
 */
export function useSignOut({
  accountGone = false,
  back,
  kithToo = true
}: {
  accountGone?: boolean
  back?: string
  /** Off for a visitor another site's link brought: it ends nothing on Kith.town. */
  kithToo?: boolean
} = {}): () => Promise<boolean> {
  // Probed, as `LaunchPlay` does: a component test may have no router.
  const router = useRouter({ warn: false })
  return useCallback(async () => {
    let ended = accountGone
    let copyLeft = false
    const leaveKith = kithToo ? leavingKith() : null
    const goHome = () =>
      void router?.navigate({ to: '/', ...(back !== undefined && { replace: true }) })
    const goBack = () => {
      if (back === undefined) goHome()
      else window.location.replace(back)
    }
    try {
      const [{ signOutHere }, { keptForNobody, keptHere }] = await Promise.all([
        import('kithtown/ui/sign-out'),
        import('./keptHere.model')
      ])
      const answer = await signOutHere({
        kept: accountGone ? keptForNobody() : keptHere(),
        end: async signal => {
          // Not waited for: a stalled request would hold up the removal.
          if (accountGone) void signOut(AbortSignal.timeout(15_000)).catch(captureException)
          else await signOut(signal)
          ended = true
          // Removing the browser's copy may take a while, and a reload meanwhile end it here.
          if (leaveKith !== null) markSignOutNotice('stillOnKith')
        }
      })
      if (answer === 'stayed') {
        if (back !== undefined) goBack()
        return true
      }
    } catch (err: unknown) {
      captureException(err)
      if (!ended) {
        toast.error(buildAccountCopy('notSignedOut'))
        // The page passed through has nothing to say it on.
        if (back !== undefined) goHome()
        return false
      }
      copyLeft = true
    }
    forgetUnsaved()
    if (leaveKith === null) {
      if (copyLeft) {
        goHome()
        saySignOutNotice('signedOutCopyLeft')
      } else goBack()
      return !copyLeft
    }
    const going = await goByKith(leaveKith, back === undefined ? appPath('/') : pathOf(back), {
      replace: back !== undefined,
      copyLeft
    })
    if (!going) goHome()
    return going
  }, [router, accountGone, back, kithToo])
}
