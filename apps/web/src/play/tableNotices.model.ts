/**
 * What a member is told about their Games wherever they are in the app
 * (play.md §5), pure: whose notice leads the strip, which Game a page
 * belongs to, and what is the viewer's own doing and so not announced.
 */

import type { TableEvent } from '../rooms/game/events'

/** How long "You now mediate" stays pinned unless dismissed: long enough to be met at the next visit. */
const ROLE_PINNED_MS = 7 * 24 * 60 * 60_000

/** What a screen has already heard of one Game's events: each id's line as last toasted. */
export type Heard = ReadonlyMap<string, string>

/**
 * The hand over that made the viewer this Game's Mediator, while it is news:
 * the newest `role` event, about them, by someone else, recent and not
 * dismissed. Null once somebody else was appointed after them.
 */
export function pinnedRole(
  events: readonly TableEvent[],
  dismissed: ReadonlySet<string>,
  viewerId: string | null,
  now: number
): TableEvent | null {
  const last = events.filter(event => event.kind === 'role').sort((a, b) => b.ts - a.ts)[0]
  if (last === undefined || last.about !== viewerId || last.actorId === viewerId) return null
  return now - last.ts < ROLE_PINNED_MS && !dismissed.has(last._id) ? last : null
}

/**
 * Whether `pathname` is one of a Game's own pages (r2 C5): its page and
 * everything under it (Prep), or the sheet of one of
 * the viewer's pilots in it. "Session ended" shows there and nowhere else.
 */
export function onGamePages(
  pathname: string,
  gameRoot: string,
  pilotRoots: readonly string[]
): boolean {
  const path = pathname.replace(/\/$/, '')
  return [gameRoot, ...pilotRoots].some(root => path === root || path.startsWith(`${root}/`))
}

/**
 * The Game whose pages `pathname` is one of (`onGamePages`), or null on a
 * page that is no Game's: a Game's alert is never pinned over another Game's
 * pages (r3 H1).
 */
export function gameOfPage(
  pathname: string,
  games: readonly { id: string; root: string; pilotRoots: readonly string[] }[]
): string | null {
  return games.find(game => onGamePages(pathname, game.root, game.pilotRoots))?.id ?? null
}

/** One notice on the strip: the Stop Sign leads, then who runs the table, then the rest newest first. */
export type StackedNotice = {
  key: string
  rank: 'stop' | 'role' | 'news'
  /** When it became news: the newest leads. */
  ts: number
}

const FIRST: Record<StackedNotice['rank'], number> = { stop: 0, role: 1, news: 2 }

/** The one notice the strip shows, and what waits behind it; `top` is null with none. */
export function shownNotices<N extends StackedNotice>(
  notices: readonly N[]
): { top: N | null; rest: N[] } {
  const [top = null, ...rest] = [...notices].sort(
    (a, b) => FIRST[a.rank] - FIRST[b.rank] || b.ts - a.ts
  )
  return { top, rest }
}

/** The tab's title while a Stop Sign is up. */
export function pausedTitle(title: string, prefix: string): string {
  return title.startsWith(prefix) ? title : `${prefix}${title}`
}

/** The tab's title once it is lifted. */
export function resumedTitle(title: string, prefix: string): string {
  return title.startsWith(prefix) ? title.slice(prefix.length) : title
}

/** A Game as the notices remember it between two readings of the viewer's Games. */
export type KnownGame = { _id: string; name: string }

/** Games the viewer is leaving or deleting themselves: their own doing, so not announced. */
const ownLeaving = new Set<string>()

/** The viewer is leaving (or deleting) `gameId` themselves; call the answer if it did not happen. */
export function leavingOnPurpose(gameId: string): () => void {
  ownLeaving.add(gameId)
  return () => {
    ownLeaving.delete(gameId)
  }
}

/**
 * The Games the viewer was in at the last reading and is in no longer, not by
 * their own doing (r2 B4): its Mediator removed them, or deleted it.
 */
export function gamesGone(before: readonly KnownGame[], now: readonly KnownGame[]): KnownGame[] {
  const still = new Set(now.map(game => game._id))
  return before.filter(game => !still.has(game._id) && !ownLeaving.delete(game._id))
}

/** Games whose Mediator role the viewer is handing on themselves: their own doing, so not announced. */
const ownStandingDown = new Set<string>()

/** The viewer is handing `gameId`'s Mediator role on themselves; call the answer if it did not happen. */
export function standingDownOnPurpose(gameId: string): () => void {
  ownStandingDown.add(gameId)
  return () => {
    ownStandingDown.delete(gameId)
  }
}

/**
 * Whether the viewer just stopped mediating `gameId`, not by their own doing
 * (r3 A4): the Mediator handed the role on.
 */
export function lostRole(before: boolean | null, now: boolean, gameId: string): boolean {
  if (before !== true || now) return false
  return !ownStandingDown.delete(gameId)
}

/**
 * Forget every leave and stand-down marked on purpose. Tests only: a test that
 * presses Leave or Delete leaves its Game marked here for every later file in
 * the process, which would then hear nothing of that Game going.
 */
export function resetOwnActsForTests(): void {
  ownLeaving.clear()
  ownStandingDown.clear()
}
