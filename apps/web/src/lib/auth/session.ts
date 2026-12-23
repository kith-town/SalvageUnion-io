/**
 * The app's session, as the site Worker keeps it (`src/worker/auth/`): an
 * HttpOnly cookie this code never sees, and who it signs in, from
 * `/auth/session`.
 *
 * The first answer settles the handshake. Out of reach it does not come: the
 * state stays loading and reads as unreachable (`useSessionUnreachable`),
 * which `SyncProvider` takes with the device's stored session as offline. It
 * is asked again, less and less often, and at once when the browser is back
 * online or the tab is looked at.
 */

import { useSyncExternalStore } from 'react'
import { buildAccountCopy } from '../../messages/build-account'
import { RoomDeclined } from '../../replica/roomSocket'
import { lostOnTheWay } from '../../replica/sync'
import { appPath } from '../appBase'
import { localStore } from '../safeLocalStorage'
import type { SessionAnswer } from './paths'
import { AUTH_PATHS, KITH, SITE_HOST } from './paths'
import { writeStoredSession } from './storedSession'

type AuthState = { isLoading: boolean; isAuthenticated: boolean }

let state: AuthState = { isLoading: true, isAuthenticated: false }
let cached: SessionAnswer | null = null
let started = false
/** The first answer is still owed, and the last ask went unanswered. */
let unreachable = false
/** How many asks in a row went unanswered. */
let failures = 0
let again: ReturnType<typeof setTimeout> | undefined
/** Whether the last session ended by the player's own hand (sign-out, deletion), not a lapse. */
let endedOnPurpose = false
const listeners = new Set<() => void>()

function settle(answer: SessionAnswer | null): void {
  const before = cached?.person ?? null
  cached = answer
  failures = 0
  clearTimeout(again)
  if (answer !== null) endedOnPurpose = false
  writeStoredSession(localStore(), answer?.account ?? null)
  const next = { isLoading: false, isAuthenticated: answer !== null }
  const reached = unreachable
  unreachable = false
  const same =
    !reached && next.isLoading === state.isLoading && next.isAuthenticated === state.isAuthenticated
  if (same && before === (cached?.person ?? null)) return
  if (!same) state = next
  for (const listener of listeners) listener()
}

/** Waits before the first question is asked again: at most 30 s. */
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]
/** How long an answer may take; a network that carries nothing never fails by itself. */
const ANSWER_MS = 10_000

/** No answer to the first question: say so, and ask again before long. */
function unanswered(): void {
  if (!state.isLoading) return
  clearTimeout(again)
  again = setTimeout(() => void ask(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)])
  if (unreachable) return
  unreachable = true
  for (const listener of listeners) listener()
}

/** Who the Worker says is signed in, null for nobody; undefined when no answer of its own came. */
async function answerOf(waitMs: number): Promise<SessionAnswer | null | undefined> {
  let res: Response
  try {
    res = await fetch(AUTH_PATHS.session, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(waitMs)
    })
  } catch {
    return undefined
  }
  if (!res.ok) {
    // Read to the end: a body left unread keeps the request open in the
    // browser, and the page never goes network-idle.
    await res.text().catch(() => '')
    return res.status === 401 ? null : undefined
  }
  // A captive portal answers with its own page, and says it is well.
  const answer = (await res.json().catch(() => null)) as SessionAnswer | null
  return typeof answer?.account === 'string' ? answer : undefined
}

/** Asks the Worker; when it could not be reached, nothing is settled. */
async function ask(): Promise<void> {
  const answer = await answerOf(ANSWER_MS)
  if (answer === undefined) unanswered()
  else settle(answer)
}

/** Whether the Worker answers at all, within `waitMs`; settles nothing. */
export async function workerAnswers(waitMs: number): Promise<boolean> {
  return (await answerOf(waitMs)) !== undefined
}

/** The question in flight (`sessionLapsed`), so rooms refused together ask once. */
let asking: Promise<void> | null = null

/**
 * Ask the Worker again whether the session stands (a room keeps refusing this
 * tab's socket); answers true when it was signed in and is no longer: the
 * sign-in lapsed, and the page is now signed out. Unreachable, it answers
 * false and settles nothing.
 */
export async function sessionLapsed(): Promise<boolean> {
  const was = cached !== null
  asking ??= ask().finally(() => {
    asking = null
  })
  await asking
  return was && !state.isLoading && cached === null
}

function start(): void {
  if (started || typeof window === 'undefined') return
  started = true
  void ask()
  const askNow = () => {
    if (state.isLoading && !document.hidden) void ask()
  }
  window.addEventListener('online', askNow)
  document.addEventListener('visibilitychange', askNow)
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether the session is settled yet, and signed in. */
export function useSession(): AuthState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state
  )
}

/** Whether anyone is signed in, for code outside the tree, once the Worker has said. */
export function signedIn(): Promise<boolean> {
  return new Promise(resolve => {
    const stop = subscribe(() => heard())
    const heard = () => {
      if (state.isLoading) return
      stop()
      resolve(state.isAuthenticated)
    }
    heard()
  })
}

/** Whether the first answer is still owed because the Worker is out of reach. */
export function useSessionUnreachable(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => unreachable,
    () => false
  )
}

/**
 * Who the rooms name the signed-in player as (their account's id), `null`
 * until the session is answered or once signed out. Under the rooms it is
 * the id a member, a seat or a unit's owner is compared with.
 */
export function useMyPerson(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => cached?.person ?? null,
    () => null
  )
}

/** `useMyPerson`, for code outside the tree. */
export const myPerson = (): string | null => cached?.person ?? null

/**
 * Off to Discord, and back to `route` in the app (the app's front door if
 * unset). An invite passes its own route, so signing in from it comes back to
 * it and joins.
 */
export function signIn(route = '/'): void {
  window.location.assign(signInHref(appPath(route), window.location.hostname))
}

/**
 * Where Sign in goes: Sign in with Kith on salvageunion.io, the one host Kith
 * hands visitors back to; Discord's own round trip on a local build.
 */
export function signInHref(to: string, hostname: string): string {
  const back = encodeURIComponent(to)
  return hostname === SITE_HOST
    ? `${AUTH_PATHS.handOff}?from=${KITH.name}&sign-in=1&to=${back}`
    : `${AUTH_PATHS.signIn}?to=${back}`
}

/**
 * Whether the session ended by the player's own hand (signed out, or the
 * account deleted) rather than lapsing: a lapse keeps the edits still
 * waiting on the device (`replica/persist.ts`'s `dropFromDevice`).
 */
export function sessionEndedOnPurpose(): boolean {
  return endedOnPurpose
}

/** Ends the session; throws when the Worker could not. */
export async function signOut(signal: AbortSignal): Promise<void> {
  const res = await fetch(AUTH_PATHS.signOut, {
    method: 'POST',
    credentials: 'same-origin',
    signal
  })
  if (!res.ok) throw new Error(`sign-out answered ${res.status}`)
  endedOnPurpose = true
  settle(null)
}

/**
 * Sign out pressed once the session had lapsed: the Worker still notes it on this
 * browser, so the next Sign in asks who it is rather than taking Kith.town's word.
 * Not a sign-out to this page (`endedOnPurpose`): edits waiting stay. False when it
 * could not.
 */
export async function noteSignOut(): Promise<boolean> {
  return await fetch(AUTH_PATHS.signOut, {
    method: 'POST',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(5_000)
  }).then(
    res => res.ok,
    () => false
  )
}

/**
 * Deletes the account through the Worker, which ends every session with it.
 * A refusal throws its words, so `useServerAction` says them.
 */
export async function deleteAccount(): Promise<void> {
  const res = await fetch(AUTH_PATHS.deleteAccount, {
    method: 'POST',
    credentials: 'same-origin'
  }).catch(lostOnTheWay)
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { errorMessage?: string }
    if (res.status === 409 && body.errorMessage) throw new RoomDeclined(body.errorMessage)
    throw new Error(`account deletion answered ${res.status}: ${body.errorMessage ?? ''}`)
  }
  endedOnPurpose = true
  settle(null)
}

/**
 * Everything the account holds, as the Worker's export file
 * (`GET /auth/export-account`). A refusal throws its words, so
 * `useServerAction` says them and no error lands in a saved file.
 */
export async function exportAccount(): Promise<Blob> {
  const res = await fetch(AUTH_PATHS.exportAccount, { credentials: 'same-origin' }).catch(
    lostOnTheWay
  )
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { errorMessage?: string }
    if (res.status === 409 && body.errorMessage) throw new RoomDeclined(body.errorMessage)
    // The sign-in lapsed: the page signs out, and the player is told to sign in, not to wait.
    if (res.status === 401) {
      await sessionLapsed()
      throw new RoomDeclined(buildAccountCopy('signInToDownload'))
    }
    throw new Error(`account export answered ${res.status}: ${body.errorMessage ?? ''}`)
  }
  return res.blob().catch(lostOnTheWay)
}

/** The test seam's client half (`TestAuthBridge`); the Worker refuses it without `TEST_AUTH`. */
export async function testSignIn(
  email: string,
  password: string,
  flow: 'signUp' | 'signIn'
): Promise<void> {
  const res = await fetch(AUTH_PATHS.testSignIn, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, flow })
  })
  if (!res.ok) throw new Error(`test sign-in answered ${res.status}: ${await res.text()}`)
  await ask()
}
