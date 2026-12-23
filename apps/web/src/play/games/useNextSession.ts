/**
 * The plans a Game's recap names (r6 C1, MD6-09; r7 C10, MD7-09): for
 * whoever runs the table, their plan's sessions from Prep (each its title,
 * else its day). The next is the first whose day has not passed; a plan
 * dated the day the table last played, once that session has ended, is the
 * last session, never the next, as is one the room marked played (r8 B8). For everyone else the next day the table
 * meets. Null with none. A Game on Kith.town meets when Kith.town says, so the
 * next is of that day (`kithDayOf`), whatever Prep says.
 */

import { formatDay, todayDay } from '../../lib/formatDate'
import type { GameCallResult } from '../../replica/roomCalls'
import { useGamesQuery } from '../../replica/roomCalls'
import type { KithSide } from './useKithSide'

type Game = NonNullable<GameCallResult<'games.get'>>

type PlannedSession = {
  title?: string | undefined
  date?: string | undefined
  /** The day the room marked it played (r8 B8). */
  played?: string | undefined
}

export type SessionPlans = { next: string | null; last: string | null }

/** What the recap reads, given the day the last session ended on (null: none has). */
export type PlansFor = (playedOn: string | null) => SessionPlans

function named(session: PlannedSession): string | null {
  const title = session.title?.trim() ?? ''
  if (title !== '') return session.date ? `${title} · ${formatDay(session.date)}` : title
  return session.date ? formatDay(session.date) : null
}

/** Sorts after every day the planner takes. */
const NO_DAY = '9999-12-31'

/** The next and last plans, pure: `today` and `playedOn` are days (`YYYY-MM-DD`). */
export function sessionPlans(
  sessions: readonly PlannedSession[],
  days: readonly string[],
  today: string,
  playedOn: string | null,
  kithDay?: string
): SessionPlans {
  const playedToday = playedOn === today
  const passed = (day: string | undefined) =>
    day !== undefined && (day < today || (day === today && playedToday))
  // A plan the room marked played (r8 B8) has passed, whatever its day.
  const over = (s: PlannedSession) => s.played !== undefined || passed(s.date)
  // By its day; one with no day yet comes after every one that has it, as Prep lists them.
  const upcoming = sessions
    .filter(s => !over(s))
    .sort((a, b) => (a.date ?? NO_DAY).localeCompare(b.date ?? NO_DAY))
    .at(0)
  // Kith.town's day takes the place of a day to come, as in The Campaign's box (`TheGame`).
  const onKith = kithDay !== undefined && days.some(d => d >= today) ? kithDay : undefined
  // The plan Prep gave that day, if any: which of the others is meant is unknown.
  const then = sessions.find(s => s.played === undefined && s.date === onKith)
  // The plan of a session still to start is not the last one, whatever was played earlier that day.
  const past = sessions
    .filter(s => s !== then && over(s))
    .sort((a, b) => String(a.played ?? a.date).localeCompare(String(b.played ?? b.date)))
    .at(-1)
  const day = days.find(d => !passed(d) && d >= today)
  const planned = upcoming === undefined ? null : named(upcoming)
  const next = planned ?? (day === undefined ? null : formatDay(day))
  return {
    next: onKith === undefined ? next : then ? named(then) : formatDay(onKith),
    last: past === undefined ? null : named(past)
  }
}

/**
 * The day Kith.town has the Game next meeting, on the viewer's own clock: the first
 * session yet to start, so not the one on now. It stands until then, as in the Kith.town tab. Undefined with none, or unread.
 */
export function kithDayOf(kith: KithSide | null | undefined): string | undefined {
  const table = kith?.table
  if (!table) return undefined
  const next = [...(table.next ? [table.next] : []), ...table.upcoming].find(
    s => s.startsAt * 1000 > Date.now()
  )
  return next && todayDay(new Date(next.startsAt * 1000))
}

export function useNextSession(game: Game, kithDay: string | undefined): PlansFor {
  // The plan is the table runner's alone (`plan.read`): nobody else asks for it.
  const plan = useGamesQuery('plan.get', game.tableRunner ? { gameId: game._id } : 'skip')
  const today = todayDay()
  return playedOn =>
    sessionPlans(plan?.sessions ?? [], game.sessionDays ?? [], today, playedOn, kithDay)
}
