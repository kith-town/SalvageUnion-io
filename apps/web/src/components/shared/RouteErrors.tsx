/**
 * The two error screens the router renders when something below it throws.
 *
 * - **`RootErrorComponent`** is the last resort, on the root route. It replaces
 *   the whole app — header included — because what failed may be the chrome
 *   itself (a rejected game-data preload behind the root gate), so the only
 *   honest recovery is a reload.
 * - **`RouteErrorComponent`** is the router's `defaultErrorComponent`, so every
 *   other route gets its own boundary. A throw inside Play, a sheet or
 *   a Game replaces only that route's content, leaves the header in place to
 *   navigate away with, and offers a retry, rather than blanking the app.
 *
 * Each offers, beside it, Copy details and Report it (`CrashReport`): the
 * reader's own report, which they see before it is sent. Neither reports
 * anything by itself. Reporting happens once, for every error boundary
 * in the tree, in the `createRoot` hooks `main.tsx` installs
 * (`reactRootErrorHandlers` in `lib/observability.ts`) — React calls them for
 * each error a boundary catches, so reporting here as well would send each
 * crash twice.
 */

import type { ErrorComponentProps } from '@tanstack/react-router'
import { useRouter } from '@tanstack/react-router'
import { FEEDBACK_TO } from 'game-domain/feedbackAddress'
import { ClipboardCopy, Mail } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useState } from 'react'
import { fontSize, iconSize, space, themed } from '../../design/tokens'
import { isChunkError } from '../../lib/observability'
import { crashDetails, reportMailto } from '../../lib/reportMail'
import { savedWorkCopy } from '../../lib/routeErrorCopy'
import { sharedCopy } from '../../messages/components-shared'
import type { SyncStatus } from '../../replica/sync'
import { syncStatus } from '../../replica/sync'
import { CopiedIcon, CopiedStatus } from '../atoms/Copied'
import { useCopied } from '../atoms/useCopied'
import { Box, Button, RecoveryPanel } from '../index'
import { FullPageShell } from './RouteFallbacks'

/** The sync status, or null if even that cannot be read in this state. */
function currentStatus(): SyncStatus | null {
  try {
    return syncStatus()
  } catch {
    // This runs inside the error screen: the error that put us here is what
    // gets reported, and a second throw would only replace it with this one.
    return null
  }
}

/** The error text in the Box's body: small, scrolling sideways when long. */
const ERROR_DUMP = {
  color: themed.ink,
  fontSize: fontSize.chip,
  lineHeight: '1rem',
  margin: 0,
  maxWidth: '100%',
  overflow: 'auto',
  textAlign: 'left'
} satisfies CSSProperties

/** A route's error screen: the panel centred in the route's own content. */
const ROUTE_SHELL = {
  display: 'flex',
  justifyContent: 'center',
  padding: space[24]
} satisfies CSSProperties

/** The error text itself — development builds only. */
function DevErrorDump({ error }: { error: unknown }): ReactNode {
  if (!import.meta.env.DEV) return null
  return (
    <Box>
      <pre style={ERROR_DUMP}>{error instanceof Error ? error.message : String(error)}</pre>
    </Box>
  )
}

/**
 * A crash's quieter acts, beside Try again: Copy details (the error, the
 * route, the build and the time) and Report it, an email with them
 * filled in, which the reader sees before sending.
 */
function CrashReport({ error }: { error: unknown }) {
  const { copied, flash } = useCopied()
  const [at] = useState(() => new Date())
  const route = typeof window === 'undefined' ? '' : window.location.pathname
  const details = crashDetails(error, { route, at })
  const copy = () => {
    void navigator.clipboard
      ?.writeText(`${details}\n${sharedCopy('reportTo', { address: FEEDBACK_TO })}`)
      .then(flash)
      .catch(() => undefined)
  }
  return (
    <>
      <Button variant="default" onClick={copy}>
        <CopiedIcon
          copied={copied}
          icon={<ClipboardCopy aria-hidden="true" size={iconSize.full} />}
          size="full"
        />
        {sharedCopy('copyDetails')}
      </Button>
      <CopiedStatus copied={copied} />
      <Button
        variant="ghost"
        href={reportMailto({
          subject: sharedCopy('crashMailSubject', { route }),
          body: sharedCopy('crashMailBody', { details })
        })}
        linkAs="a"
        title={sharedCopy('reportTo', { address: FEEDBACK_TO })}
      >
        <Mail aria-hidden="true" size={iconSize.full} />
        {sharedCopy('reportThis')}
        <span className="su-sr-only"> {sharedCopy('byEmail')}</span>
      </Button>
    </>
  )
}

/** Top-level error boundary: replaces the whole app and offers a reload. */
export function RootErrorComponent({ error }: ErrorComponentProps) {
  return (
    <FullPageShell>
      <RecoveryPanel
        title={sharedCopy('somethingWentWrong')}
        message={sharedCopy('theAppHitAnUnexpected', {
          savedWorkCopy: savedWorkCopy(currentStatus())
        })}
        action={{ label: sharedCopy('tryAgain'), onClick: () => window.location.reload() }}
        more={<CrashReport error={error} />}
      >
        <DevErrorDump error={error} />
      </RecoveryPanel>
    </FullPageShell>
  )
}

/**
 * Per-route error boundary: replaces one route's content, keeps the header.
 *
 * "Try again" re-renders the route and re-runs its loader — `reset` clears
 * this boundary, `invalidate` discards the failed match — without a reload.
 * A script that failed to load needs one (`isChunkError`), once back online.
 */
export function RouteErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter()

  return (
    <div style={ROUTE_SHELL}>
      <RecoveryPanel
        title={sharedCopy('thisPageHitAnError')}
        message={sharedCopy('somethingOnThisPageDid', {
          savedWorkCopy: savedWorkCopy(currentStatus())
        })}
        action={{
          label: sharedCopy('tryAgain'),
          onClick: () => {
            if (isChunkError(error) && navigator.onLine) return window.location.reload()
            reset()
            void router.invalidate()
          }
        }}
        more={<CrashReport error={error} />}
      >
        <DevErrorDump error={error} />
      </RecoveryPanel>
    </div>
  )
}
