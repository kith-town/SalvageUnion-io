/**
 * The account's reads and writes, on the Worker's routes (`ACCOUNT_PATHS`,
 * `worker/accountRoutes.ts`): who is signed in, their profile,
 * their feedback, an admin's metrics, and the build floor.
 *
 * A read is fetched once per signed-in player and shared by every component
 * that asks; a write fetches again what it changed.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useAwaited, useIsHeld } from '../../replica/awaited'
import { RoomDeclined } from '../../replica/roomSocket'
import { lostOnTheWay } from '../../replica/sync'
import { ACCOUNT_PATHS } from '../../rooms/routes'
import type { Me } from '../../worker/accountRoutes'
import type { MetricsRead } from '../../worker/shared/signals'
import { useMyPerson } from '../auth/session'

/** Who is signed in, or null for nobody. */
export type MeAnswer = Me | null
/** The name and avatar overrides; a blank one clears it, one left out is kept. */
type ProfilePatch = { displayName?: string | null; avatarUrl?: string | null }
/** One "Suggest or report" note; `page` is the app path it was sent from. */
type FeedbackNote = { kind: 'suggestion' | 'report'; text: string; page?: string }
/** The admin metrics, or null for anyone else. */
export type AdminMetrics = MetricsRead | null

/** How long an answer may take: a network that carries nothing never fails by itself. */
const ASK_WAIT_MS = 30_000

/** One Worker route's answer as JSON; a refusal throws a `RoomDeclined` with its words. */
async function ask<T>(path: string, init?: { body: unknown }): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(init === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(init.body)
        }),
    signal: AbortSignal.timeout(ASK_WAIT_MS)
  }).catch(lostOnTheWay)
  const answer = (await res.json().catch((cause: unknown) => {
    // Cut off on the way, or a network's own sign-in page in its place, it is no answer.
    if (cause instanceof SyntaxError && !res.ok) return null
    return lostOnTheWay(cause)
  })) as { refusal?: string } | null
  if ((res.status === 400 || res.status === 503) && typeof answer?.refusal === 'string') {
    throw new RoomDeclined(answer.refusal)
  }
  if (!res.ok) throw new Error(`${path} answered ${res.status}`)
  return answer as T
}

// ── Worker reads, shared by key ───────────────────────────────────────────

/** Waits before a read nothing answered is asked again, while something still shows it. */
const RETRY_MS = [2_000, 5_000, 15_000, 30_000]

type Entry = {
  value: unknown
  loaded: boolean
  asking: boolean
  failures: number
  listeners: Set<() => void>
}
const entries = new Map<string, Entry>()

function entryOf(key: string): Entry {
  let entry = entries.get(key)
  if (entry === undefined) {
    entry = { value: undefined, loaded: false, asking: false, failures: 0, listeners: new Set() }
    entries.set(key, entry)
  }
  return entry
}

function load(key: string, path: string): void {
  const entry = entryOf(key)
  if (entry.asking) return
  entry.asking = true
  void ask(path)
    .then(
      value => {
        entry.value = value
        entry.loaded = true
        entry.failures = 0
      },
      // Unreachable: the read stays loading, and is asked again a few times.
      () => {
        const wait = RETRY_MS[entry.failures++]
        if (wait === undefined) return
        setTimeout(() => {
          if (entry.listeners.size > 0) load(key, path)
        }, wait)
      }
    )
    .finally(() => {
      entry.asking = false
      for (const listener of entry.listeners) listener()
    })
}

/** Ask again for every held read of `path`; the components showing it follow. */
function reload(path: string): void {
  for (const key of entries.keys()) if (key.startsWith(`${path}|`)) load(key, path)
}

/** `path`'s answer for the signed-in player, `undefined` while loading or skipped. */
function useWorkerRead<T>(path: string, enabled: boolean): T | undefined {
  const person = useMyPerson()
  const key = enabled && person !== null ? `${path}|${person}` : null
  const subscribe = useCallback(
    (listener: () => void) => {
      if (key === null) return () => undefined
      const entry = entryOf(key)
      entry.listeners.add(listener)
      return () => entry.listeners.delete(listener)
    },
    [key]
  )
  const value = useSyncExternalStore(
    subscribe,
    () => (key === null ? undefined : entries.get(key)?.value),
    () => undefined
  )
  useEffect(() => {
    if (key === null || entryOf(key).loaded) return
    entryOf(key).failures = 0
    load(key, path)
  }, [key, path])
  const held = useIsHeld()
  // Failed once, it is asked again, and what shows it stops waiting.
  useAwaited(
    useSyncExternalStore(
      subscribe,
      () =>
        held && key !== null && entries.get(key)?.loaded !== true && !entries.get(key)?.failures,
      () => false
    )
  )
  return value as T | undefined
}

// ── The hooks ─────────────────────────────────────────────────────────────

/** Who is signed in; skipped while `enabled` is false. */
export function useMe(enabled = true): MeAnswer | undefined {
  return useWorkerRead<MeAnswer>(ACCOUNT_PATHS.me, enabled)
}

/** Set the display name or avatar override. */
export function useUpdateProfile(): (patch: ProfilePatch) => Promise<void> {
  return useCallback(async (patch: ProfilePatch) => {
    await ask(ACCOUNT_PATHS.profile, { body: patch })
    reload(ACCOUNT_PATHS.me)
  }, [])
}

/** "Suggest or report". */
export function useSubmitFeedback(): (note: FeedbackNote) => Promise<null> {
  return useCallback((note: FeedbackNote) => ask<null>(ACCOUNT_PATHS.feedback, { body: note }), [])
}

/** The usage metrics for an admin, null for anyone else. */
export function useAdminMetrics(): AdminMetrics | undefined {
  return useWorkerRead<AdminMetrics>(ACCOUNT_PATHS.metrics, true)
}

/** The backend's build floor, from the Worker; `undefined` when it could not be asked. */
export function askFloor(): Promise<number | undefined> {
  return ask<number>(ACCOUNT_PATHS.floor).then(
    floor => (typeof floor === 'number' ? floor : undefined),
    () => undefined
  )
}
