/**
 * SyncProvider: works out the sync status (`sync.ts`) once, near the root,
 * and publishes it to the tree (`useSync`) and to the replica's writers.
 * `ReplicaSync` (mounted once, in the root route) keeps the replica the
 * signed-in account's.
 */

import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useSession, useSessionUnreachable, workerAnswers } from '../lib/auth/session'
import { useBuildFloor } from '../lib/connection/buildFloor'
import { openRoomsNow, useCutOff } from './line'
import { flushOutbox } from './outbox'
import { sessionAccount } from './persist'
import { onRoomOpen } from './roomSocket'
import { setSyncStatus, syncStatusOf } from './sync'
import type { SyncState } from './syncContext'
import { SyncContext } from './syncContext'

/** `navigator.onLine`, kept current by the browser's own events. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

/** How long the Worker has to answer a page whose rooms went, and how often it is asked. */
const REACH_WAIT_MS = 3_000
const REACH_EVERY_MS = 10_000

/**
 * Whether the server is out of reach: no room answers, and nor does the
 * Worker over plain HTTP. A network that refuses only sockets still opens
 * the account's pages, so it is not offline.
 */
function useReachLost(): boolean {
  const cutOff = useCutOff()
  const [lost, setLost] = useState(false)
  useEffect(() => {
    if (!cutOff) return
    let over = false
    let was: boolean | null = null
    let next: ReturnType<typeof setTimeout> | undefined
    const ask = async () => {
      const answers = await workerAnswers(REACH_WAIT_MS)
      if (over) return
      // Back from being out of reach, the rooms get the first chance to open:
      // live before one has, an edit would be refused rather than wait.
      const back = answers && was === false
      was = answers
      if (back) openRoomsNow()
      else setLost(!answers)
      next = setTimeout(ask, REACH_EVERY_MS)
    }
    void ask()
    return () => {
      over = true
      clearTimeout(next)
      setLost(false)
    }
  }, [cutOff])
  return cutOff && lost
}

export function SyncProvider({ children }: { children: ReactNode }) {
  // Both flags matter: `isAuthenticated` is false for the whole initial
  // handshake, so on its own it would read that window as signed out.
  const { isAuthenticated, isLoading } = useSession()
  // The one build-floor subscriber: a tab older than the backend stops writing
  // and reloads onto the new build.
  const outdated = useBuildFloor()
  // Online is the browser's word; the rooms and the session check say whether it is so.
  const browserOnline = useOnline()
  const lost = useReachLost()
  const unreachable = useSessionUnreachable()
  const online = browserOnline && !lost && !unreachable
  const authSettled = !isLoading
  const storedSession = useMemo(
    () => !authSettled && !online && sessionAccount() !== null,
    [authSettled, online]
  )
  const status = syncStatusOf({ authSettled, signedIn: isAuthenticated, online, storedSession })

  // The replica's writers are not components: the status is pushed to them.
  useEffect(() => setSyncStatus(status, outdated), [status, outdated])

  const state = useMemo<SyncState>(
    () => ({
      status,
      canWrite: status === 'live' && !outdated,
      canEditOwn: (status === 'live' || status === 'offline') && !outdated,
      outdated
    }),
    [status, outdated]
  )

  // Back live: what waited in the outbox goes up; what is refused is the
  // player's to answer (`RefusedEdits`). Live can come before a room's socket
  // opens, so each opening sends again.
  useEffect(() => {
    if (status !== 'live' || outdated) return
    const flush = () => void flushOutbox()
    flush()
    return onRoomOpen(flush)
  }, [status, outdated])
  return <SyncContext.Provider value={state}>{children}</SyncContext.Provider>
}
