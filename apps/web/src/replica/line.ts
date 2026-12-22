/**
 * line: whether this tab reaches the rooms (ADR-064). The browser's own
 * `navigator.onLine` misses the common failures at a table: weak wifi, a
 * captive portal, a phone that moved between networks. There a socket stays
 * "open" while nothing crosses it, for minutes.
 *
 *  - `watchLine`: one socket's watch. What is sent is answered at once by a
 *    room, so silence after a send means the line is dead, and the socket is
 *    given up for a new one. A line nobody uses is asked something now and
 *    then while its table is on screen, and when the tab is looked at again.
 *  - `useCutOff`: no room has been open for a while. `SyncProvider` then reads
 *    as offline, so every surface says so and the player's own edits wait in
 *    the outbox, while the rooms go on trying (`ReplicaSync`).
 */

import { useSyncExternalStore } from 'react'

/**
 * How long a room may be silent after something was sent before it is asked
 * whether it is there: an act may be slow in the room, on a line that is well.
 */
export const ANSWER_MS = 4_000
/** How long a line has to answer that question before it is given up for dead. */
export const DOUBTED_MS = 3_000
/** How long a room's first word may take: its whole table, over a slow network. */
export const FIRST_WORD_MS = 20_000
/**
 * How many times over one room's limits stand, over all its sockets: doubled
 * when a line is given up, back to one when one answers in good time. A slow network brings a whole table in
 * one long message, silent until it is complete, and would never bring it to a
 * tab that gave up on it each time at the same point.
 */
export type Patience = { times: number }
const MOST_PATIENCE = 8

export function moreTime(patience: Patience): void {
  patience.times = Math.min(MOST_PATIENCE, patience.times * 2)
}

/** How long a socket may take to open before another is tried. */
export const OPEN_MS = 10_000
/** How long a line on screen is quiet before it is asked whether it is there. */
export const IDLE_MS = 25_000
/** How long no room is open before the tab counts as offline: longer than a deploy's reset takes.
 *  The Worker is asked then (`useReachLost`), as a network may carry pages and no sockets. */
export const CUT_OFF_MS = 5_000
/** The least the last line to go is given to come back. */
const LAST_LINE_MS = 2_000

/** The rooms this tab keeps a socket for, and whether each is open. */
const rooms = new Map<object, boolean>()
const listeners = new Set<() => void>()
let cutOff = false
let judging: ReturnType<typeof setTimeout> | undefined
/** When the first line went, of those that have not come back. */
let since: number | null = null

function set(next: boolean): void {
  if (next === cutOff) return
  cutOff = next
  for (const listener of [...listeners]) listener()
}

function judge(): void {
  const states = [...rooms.values()]
  if (!states.includes(false)) since = null
  else since ??= Date.now()
  if (rooms.size === 0 || states.includes(true)) {
    clearTimeout(judging)
    judging = undefined
    set(false)
    return
  }
  // Lines die one after another, so the wait is counted from the first; the
  // last one still has a moment to come back.
  const waited = Date.now() - (since ?? Date.now())
  judging ??= setTimeout(() => set(true), Math.max(LAST_LINE_MS, CUT_OFF_MS - waited))
}

/** `room`'s socket is open, or closed and being tried again; null once this tab keeps none for it. */
export function noteRoomLine(room: object, open: boolean | null): void {
  if (open === null) rooms.delete(room)
  else rooms.set(room, open)
  judge()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether no room has been reached for a while, though the browser may say it is online. */
export function useCutOff(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => cutOff,
    () => false
  )
}

const visible = (): boolean => typeof document === 'undefined' || !document.hidden

/** Each watched line's question, for `askEveryLine`. */
const asks = new Set<() => void>()

/** Ask every open line whether it is there: the tab is back, or another line just died. */
function askEveryLine(): void {
  for (const ask of [...asks]) ask()
}

/** Each room not open yet: its way to try again now, whatever it was waiting for. */
const waits = new Set<() => void>()

/** Hear when the server is within reach again (`openRoomsNow`), while a room is not open; answers the unsubscribe. */
export function whenReached(open: () => void): () => void {
  hearTheTab()
  waits.add(open)
  return () => waits.delete(open)
}

/** The Worker answers again, or the browser has a network: every room not open yet tries again now. */
export function openRoomsNow(): void {
  for (const open of [...waits]) open()
}

let hearing = false
/** Once, from the first line watched or waited for: a phone unlocked or a network changed may have killed them all. */
function hearTheTab(): void {
  if (hearing || typeof window === 'undefined') return
  hearing = true
  window.addEventListener('online', () => {
    askEveryLine()
    openRoomsNow()
  })
  document.addEventListener('visibilitychange', () => {
    if (!visible()) return
    askEveryLine()
    // Only once cut off: a room slow to open is not begun again at every glance.
    if (cutOff) openRoomsNow()
  })
}

export type LineWatch = {
  /** Something that takes an answer was sent; `asked`, the question itself. */
  sent: (asked?: boolean) => void
  /** The room said something: it is there. */
  heard: () => void
  stop: () => void
}

/**
 * Watch one open socket: `ask` sends something the room answers, `idle` says
 * whether a quiet line is worth asking, and `dead` hears that no answer came.
 */
export function watchLine(on: {
  ask: () => void
  idle: () => boolean
  /** Whether something sent still waits for its answer. */
  pending: () => boolean
  patience: Patience
  dead: () => void
}): LineWatch {
  hearTheTab()
  let owed: ReturnType<typeof setTimeout> | undefined
  let quiet: ReturnType<typeof setTimeout> | undefined
  let spoken = false
  /** The question is out: its time runs on, whoever else asks. */
  let questioned = false
  let askedAt = 0
  const rest = () => {
    clearTimeout(quiet)
    quiet = setTimeout(() => {
      if (visible() && on.idle()) on.ask()
      else rest()
    }, IDLE_MS)
  }
  const stop = () => {
    clearTimeout(owed)
    clearTimeout(quiet)
    asks.delete(on.ask)
  }
  asks.add(on.ask)
  rest()
  const sent = (asked = false) => {
    if (asked && spoken && !questioned) clearTimeout(owed)
    else if (owed !== undefined) return
    questioned = asked && spoken
    const over = () => {
      owed = undefined
      if (spoken && !asked) return on.ask()
      stop()
      moreTime(on.patience)
      on.dead()
      askEveryLine()
    }
    askedAt = Date.now()
    const limit = !spoken ? FIRST_WORD_MS : asked ? DOUBTED_MS : ANSWER_MS
    owed = setTimeout(over, limit * on.patience.times)
  }
  return {
    sent,
    heard: () => {
      if (owed !== undefined && Date.now() - askedAt < DOUBTED_MS) on.patience.times = 1
      clearTimeout(owed)
      owed = undefined
      questioned = false
      spoken = true
      rest()
      if (on.pending()) sent()
    },
    stop
  }
}
