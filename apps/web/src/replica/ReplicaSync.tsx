/**
 * ReplicaSync: keeps the replica the signed-in account's. Mounted
 * once, in the root route; renders nothing but the feed.
 *
 *  - Signed in: the replica is kept on the device for this account
 *    (`persist.ts`) and, live, the rooms' feed fills it (`RoomFeed`). Booted
 *    offline, what the device kept is what there is, read as arrived.
 *  - Signed out after a session: every held row and the device's copy go,
 *    whichever tab signed out, so the next account starts empty. Signed out
 *    from the start, a copy left by a session that ended while the device was
 *    away is nobody's to show, and goes too. Unless the player signed out on
 *    purpose, the edits still waiting to be sent stay on the device for the
 *    same account's next sign-in (a lapsed sign-in loses nothing).
 */

import { useEffect, useRef } from 'react'
import { sessionEndedOnPurpose } from '../lib/auth/session'
import { captureException } from '../lib/observability'
import { useCutOff } from './line'
import { forgetOutbox } from './outbox'
import { dropFromDevice, keepOnDevice, sessionAccount } from './persist'
import { forgetPlans } from './planDesk'
import { RoomFeed } from './RoomFeed'
import { clear, getView, markArrived, rowsComingChanged, setRowsComing, TABLES } from './replica'
import { forgetGamesAnswers } from './roomCalls'
import type { SyncStatus } from './sync'
import { isSignedIn, subscribeSync, syncStatus } from './sync'
import { useSync } from './syncContext'
import { guardLeaving } from './unsaved'

/** Whether the device's copy is still being read. */
let reading = false
/** Whether the feed is mounted: until it answers, every table's rows are coming. */
let feeding = false

/** Whether what the device kept is the answer: it kept something, or no room is trying to say more. */
const answersFromDevice = (): boolean =>
  !feeding || Object.values(getView()).some(rows => Array.isArray(rows) && rows.length > 0)

// Rows are on their way while the session settles (`main.tsx` boots
// `syncing`), the device is read, or the feed has yet to answer; a table's
// `hydrate()` waits only then. In a unit test, signed out, none are coming.
setRowsComing(() => reading || feeding || syncStatus() === 'syncing')
subscribeSync(rowsComingChanged)

/** Keep the replica the account's as the status moves. */
export function ReplicaSync() {
  const { status, outdated } = useSync()
  const cutOff = useCutOff()
  // Cut off, the rooms go on trying: it is their opening that ends it.
  const fed = (status === 'live' || (status === 'offline' && cutOff)) && !outdated
  // Null on mount, so a boot that starts signed in still starts keeping.
  const last = useRef<SyncStatus | null>(null)
  // Leaving asks first only while a write is not yet kept (`unsaved.ts`).
  useEffect(() => guardLeaving(), [])
  useEffect(() => {
    feeding = fed
    rowsComingChanged()
    return () => {
      feeding = false
      rowsComingChanged()
    }
  }, [fed])
  useEffect(() => {
    const was = last.current
    last.current = status
    if (status === 'signedOut') {
      // A session that ended here, or one that ended while the device was
      // away: its rows are nobody's to show.
      void dropFromDevice({ keepWaiting: !sessionEndedOnPurpose() }).catch(captureException)
      forgetOutbox()
      if (sessionEndedOnPurpose()) forgetPlans()
      forgetGamesAnswers()
      if (was !== null && was !== 'signedOut') clear()
      return
    }
    if (!isSignedIn(status)) return
    if (was !== null && isSignedIn(was)) {
      // No room answered before the line went: the device's copy is the answer,
      // if it kept anything. With none, the rows are still coming, not gone.
      if (status === 'offline' && !reading && answersFromDevice()) markArrived(TABLES)
      return
    }
    const account = sessionAccount()
    if (account === null) return
    reading = true
    rowsComingChanged()
    void keepOnDevice(account).finally(() => {
      reading = false
      // Offline, the device's copy is the answer.
      if (syncStatus() === 'offline' && answersFromDevice()) markArrived(TABLES)
      rowsComingChanged()
    })
  }, [status])
  return fed ? <RoomFeed /> : null
}
