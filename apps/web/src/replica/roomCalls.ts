/**
 * The Games' calls a screen makes: its Games, a Game's roster and invite,
 * templates, who holds what, where a unit is, a move between rooms, and
 * Discord's channels. Each goes to the Worker (`POST /__rooms/call`,
 * `worker/shared/gameCalls.ts`) by name, typed by the call the Worker
 * answers.
 *
 * A read (`useGamesQuery`) is fetched once per arguments and kept, and
 * fetched again when a room says something changed (`roomChanges.ts`) or
 * after this tab's own write (`useGamesCall`), so a screen stays as current
 * as the rooms it reads.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useMyPerson } from '../lib/auth/session'
import { captureException } from '../lib/observability'
import { ROOMS_CALL_PATH } from '../rooms/routes'
import type { GameCallArgs, GameCallName, GameCallResult } from '../worker/shared/gameCalls'
import { useAwaited } from './awaited'
import { noteRoomChange, roomChangeCount, subscribeRoomChanges } from './roomChanges'
import { RoomDeclined } from './roomSocket'
import { WritesBlockedOffline } from './sync'

export type { GameCallArgs, GameCallResult } from '../worker/shared/gameCalls'

/**
 * A call whose request never reached the Worker, or whose answer never reached
 * the page: the browser's own network failure (`Failed to fetch`, `Load
 * failed`, `NetworkError when attempting to fetch resource.`), or a page
 * unloading mid-request, which can land while the answer's body is still being
 * read (Firefox: `AbortError: The operation was aborted.`), or no answer in
 * time. The player is told as of any write nobody answered.
 */
export class RoomUnreachable extends WritesBlockedOffline {
  constructor(detail: string, options?: { cause?: unknown }) {
    super('unanswered')
    this.name = 'RoomUnreachable'
    this.cause = new Error(detail, options)
  }
}

/**
 * `keepalive`: the page is being hidden or left, and the request must outlive
 * it. `waitMs`: how long the answer may take, as a network that carries
 * nothing never fails by itself.
 */
export type RoomCallOptions = { keepalive?: boolean; waitMs?: number }

const CALL_WAIT_MS = 30_000
const READ_WAIT_MS = 15_000

/** Under the 64 KiB a keepalive request may carry, with room for multi-byte text. */
const KEEPALIVE_MAX_CHARS = 16_000

/** One call to the Worker: its value, or a `RoomDeclined` with the player's words. */
export async function roomCall<N extends GameCallName>(
  name: N,
  args: GameCallArgs<N>,
  options?: RoomCallOptions
): Promise<GameCallResult<N>> {
  const body = JSON.stringify({ name, args })
  const res = await fetch(ROOMS_CALL_PATH, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body,
    signal: AbortSignal.timeout(options?.waitMs ?? CALL_WAIT_MS),
    // A browser refuses a keepalive body over 64 KiB: a larger one goes as an ordinary request.
    ...(options?.keepalive && body.length < KEEPALIVE_MAX_CHARS ? { keepalive: true } : {})
  }).catch((cause: unknown) => {
    throw new RoomUnreachable(`${name} did not reach the server`, { cause })
  })
  if (res.status === 503) {
    // Saving is paused: the Worker says so in the player's words.
    const { refusal } = (await res.json().catch(() => ({}))) as { refusal?: string }
    if (refusal !== undefined) throw new RoomDeclined(refusal)
  }
  if (!res.ok) throw new Error(`${name} answered ${res.status}`)
  const answer = (await res.json().catch((cause: unknown) => {
    // An answer that does not parse is the Worker's bug; one cut off on the way is not.
    if (cause instanceof SyntaxError) throw cause
    throw new RoomUnreachable(`${name}’s answer did not reach the page`, { cause })
  })) as { ok: true; value: GameCallResult<N> } | { ok: false; refusal: string }
  if (!answer.ok) throw new RoomDeclined(answer.refusal)
  return answer.value
}

/** Each read's last answer, by call and arguments, and the change count it was fetched at. */
const answers = new Map<string, { value: unknown; at: number }>()
const fetching = new Map<string, number>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Waits before a read nothing answered is asked again. */
const READ_RETRY_MS = [2_000, 5_000, 15_000, 30_000]
/** Reads the room refused: no answer is coming. */
const refused = new Set<string>()
/** How many times in a row each read has gone unanswered since the change it was asked `at`. */
const failures = new Map<string, { at: number; count: number }>()

function fetchAnswer(key: string, name: GameCallName, args: unknown, at: number): void {
  if ((answers.get(key)?.at ?? -1) >= at || (fetching.get(key) ?? -1) >= at) return
  fetching.set(key, at)
  roomCall(name, args as never, { waitMs: READ_WAIT_MS }).then(
    value => {
      if ((failures.get(key)?.at ?? at) <= at) failures.delete(key)
      if ((answers.get(key)?.at ?? -1) > at) return
      answers.set(key, { value, at })
      for (const listener of listeners) listener()
    },
    (error: unknown) => {
      // A refusal on a read is an answer the screen has no way to show, and an
      // unreachable server is the player's network, not a bug: it keeps the last one.
      if (!(error instanceof RoomDeclined || error instanceof RoomUnreachable)) {
        if (!failures.has(key)) captureException(error)
      }
      if (error instanceof RoomDeclined) {
        refused.add(key)
        for (const listener of listeners) listener()
        return
      }
      if (fetching.get(key) !== at) return
      // Nothing answered: asked again, a few times, or by the next change.
      fetching.delete(key)
      const last = failures.get(key)
      const count = last?.at === at ? last.count : 0
      const wait = READ_RETRY_MS[count]
      failures.set(key, { at, count: count + 1 })
      for (const listener of listeners) listener()
      if (wait === undefined) return
      setTimeout(() => {
        // Forgotten meanwhile (signed out), or no longer the newest question.
        if (failures.get(key)?.at === at) fetchAnswer(key, name, args, at)
      }, wait)
    }
  )
}

/** The change count (`roomChangeCount`) a read's last answer was fetched at; -1 before its first. */
export function gamesReadAt<N extends GameCallName>(name: N, args: GameCallArgs<N>): number {
  return answers.get(`${name} ${JSON.stringify(args)}`)?.at ?? -1
}

/** A Games read: undefined until its first answer, and while skipped. */
export function useGamesQuery<N extends GameCallName>(
  name: N,
  args: GameCallArgs<N> | 'skip'
): GameCallResult<N> | undefined {
  const argsText = args === 'skip' ? null : JSON.stringify(args)
  const key = argsText === null ? null : `${name} ${argsText}`
  const changes = useSyncExternalStore(subscribeRoomChanges, roomChangeCount)
  useEffect(() => {
    if (key !== null && argsText !== null) fetchAnswer(key, name, JSON.parse(argsText), changes)
  }, [key, name, argsText, changes])
  // Refused, or unanswered once: whatever shows it stops waiting.
  const coming = useSyncExternalStore(
    subscribe,
    () => key !== null && !answers.has(key) && !refused.has(key) && !failures.has(key)
  )
  useAwaited(coming)
  return useSyncExternalStore(subscribe, () =>
    key === null ? undefined : answers.get(key)?.value
  ) as GameCallResult<N> | undefined
}

/**
 * A Games write: every read is fetched again once it lands. `scope` is what
 * every call from this screen carries (the Game it is in), merged under the
 * call's own arguments.
 */
export function useGamesCall<
  N extends GameCallName,
  S extends Partial<GameCallArgs<N>> = Record<never, never>
>(
  name: N,
  scope?: S
): (args: Omit<GameCallArgs<N>, keyof S>, options?: RoomCallOptions) => Promise<GameCallResult<N>> {
  const scopeText = JSON.stringify(scope ?? {})
  return useCallback(
    (args, options) =>
      roomCall(name, { ...JSON.parse(scopeText), ...args } as GameCallArgs<N>, options).finally(
        noteRoomChange
      ),
    [name, scopeText]
  )
}

/** The player as a Games read names its members and holders: their Discord id. */
export function useViewerId(): string | null {
  return useMyPerson()
}

/** Forget every answer: the session ended (they were its account's), or a test starts afresh. */
export function forgetGamesAnswers(): void {
  answers.clear()
  fetching.clear()
  failures.clear()
  refused.clear()
  for (const listener of listeners) listener()
}
