import { useRouter } from '@tanstack/react-router'
import { useCallback } from 'react'
import { toast } from '../../components/index'
import { signOut } from '../../lib/auth/session'
import { captureException } from '../../lib/observability'
import { buildAccountCopy } from '../../messages/build-account'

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
 * nothing to show them. `SignOutHandoff` then returns the SRD's menu to the
 * page it came from.
 */
export function useSignOut({ accountGone = false } = {}): () => Promise<boolean> {
  // Probed, as `LaunchPlay` does: a component test may have no router.
  const router = useRouter({ warn: false })
  return useCallback(async () => {
    let ended = accountGone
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
        }
      })
      if (answer === 'stayed') return true
    } catch (err: unknown) {
      captureException(err)
      toast.error(buildAccountCopy(ended ? 'signedOutCopyLeft' : 'notSignedOut'))
      if (ended) void router?.navigate({ to: '/' })
      return false
    }
    void router?.navigate({ to: '/' })
    return true
  }, [router, accountGone])
}
