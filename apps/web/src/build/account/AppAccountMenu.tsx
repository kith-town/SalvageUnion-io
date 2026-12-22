import { useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'
import { AccountMenu as SharedAccountMenu } from '../../components/index'
import { useMe } from '../../lib/account/accountApi'
import { readAccountHint } from '../../lib/accountHint'
import { browserStorage } from '../../lib/accountState'
import { DOC_PAGES } from '../../lib/docPages'
import { useOpenedOnce } from '../../lib/useOpenedOnce'
import { useSync } from '../../replica/syncContext'
import { useSignOut } from './useSignOut'

/** Suggest or report, a chunk of its own: fetched when it first opens. */
const FeedbackDialog = lazy(() =>
  import('./FeedbackDialog').then(m => ({ default: m.FeedbackDialog }))
)

/**
 * The app's account menu: the UI library's `AccountMenu`, the one the SRD's
 * bar shows too, over this session. The name and avatar come from
 * `useMe` (the account hint's until it answers); Settings routes in place, Sign out ends the session
 * here, and Suggest or report opens `FeedbackDialog`.
 *
 * ## When it renders
 *
 * Only for a signed-in session — Connected **or Disconnected**. Offline, the
 * player is still signed in, so the identity stays on screen. Sign out needs the
 * server; when it can't be reached, a toast says so and nothing is removed. `useMe`
 * has no answer on a cold start offline, so the trigger then shows the account
 * hint's name, or reads "Account". `HeaderAccount` also mounts it while the
 * session connects, on a browser with such a hint.
 *
 * Signed out it renders nothing; the sign-in button is the header's job
 * (`HeaderAccount.tsx`).
 */

type AppAccountMenuProps = {
  /** Avatar only — the mobile header row. */
  compact?: boolean
}

function SignedInAccountMenu({ compact = false }: AppAccountMenuProps) {
  // Until the Worker answers, the name this browser remembers, so the bar
  // is drawn at its final width.
  const answer = useMe()
  const [hint] = useState(() => readAccountHint(browserStorage()))
  const me =
    answer === undefined ? hint && { displayName: hint.name, avatarUrl: hint.avatarUrl } : answer
  const signOut = useSignOut()
  const navigate = useNavigate()
  const [feedback, setFeedback] = useState(false)
  const feedbackMounted = useOpenedOnce(feedback)

  return (
    <>
      <SharedAccountMenu
        name={me?.displayName ?? null}
        avatarUrl={me?.avatarUrl ?? null}
        compact={compact}
        onGames={() => void navigate({ to: '/campaigns' })}
        onTrainingBay={() => void navigate({ to: '/' })}
        onSettings={() => void navigate({ to: '/settings' })}
        onSignOut={signOut}
        aboutHref={DOC_PAGES.about.href}
        changelogHref={DOC_PAGES.changelog.href}
        onFeedback={() => setFeedback(true)}
      />
      {feedbackMounted && (
        <Suspense fallback={null}>
          <FeedbackDialog open={feedback} onOpenChange={setFeedback} />
        </Suspense>
      )}
    </>
  )
}

export function AppAccountMenu({ compact }: AppAccountMenuProps) {
  const { status } = useSync()
  if (status === 'signedOut') return null
  return <SignedInAccountMenu compact={compact} />
}
