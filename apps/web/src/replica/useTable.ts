/**
 * A table's state, read and written through its room: the Stop Sign, the
 * roster, the feed and the crew's vitals; and who may read each of the
 * player's saved patterns.
 *
 * `useTableRead` reads a room's record (`tableState.ts`) as the read of that
 * name answers it, and `useTableAct` sends an act of that name to a Game's
 * room, or the account room's for the solo table (`gameId` null).
 */

import { memberName } from 'game-domain/memberName'
import type { DowntimeRun } from 'game-domain/rules/downtimeList'
import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { z } from 'salvageunion-reference/zod'
import type { PatternSharing } from '../rooms/account/sharing'
import type { GameActName, GameActResult } from '../rooms/game/acts'
import type { TableEvent } from '../rooms/game/events'
import type { ACCOUNT_SOCKET_ACTS, GAME_SOCKET_ACTS } from '../rooms/game/socketActs'
import type { Member } from '../rooms/game/store'
import type { CrewVitals } from '../rooms/vitals'
import { useAwaited } from './awaited'
import type { Scope } from './replica'
import { gameScope } from './replica'
import { useGamesQuery } from './roomCalls'
import { roomReady } from './roomSocket'
import { WritesBlockedOffline } from './sync'
import type { StateTable } from './tableState'
import { readTableState, subscribeTableState } from './tableState'

/** A query's args, as a screen passes them. */
type ReadArgs = { gameId?: string | null }

/**
 * How a room answers a query a screen reads: the record table that holds it,
 * and what the query makes of that record, when not the record itself. An
 * answer keeps undefined (not yet served) as it is.
 */
type Answer = { table: StateTable; answer?: (held: object) => unknown }

/**
 * A Game's member as a screen names them: the name their account goes by
 * (`games.names`, read fresh, never stored in the Game), else the one the
 * Game last heard, else their place in the joining order, "Player 2"
 * (`memberName`, r6 C11), never one word for everybody.
 */
type GameMemberRead = Omit<Member, 'displayName' | 'avatarUrl'> & {
  displayName: string
  avatarUrl?: string
  /** No account name: `displayName` is their place in the joining order. */
  unnamed?: true
}

function memberRead(
  { displayName, avatarUrl, ...member }: Member,
  joinIndex: number
): GameMemberRead {
  const unnamed = displayName === null || displayName.trim() === ''
  return {
    ...member,
    displayName: memberName(displayName, joinIndex),
    ...(unnamed ? { unnamed: true as const } : {}),
    ...(avatarUrl === null ? {} : { avatarUrl })
  }
}

/** The name of a member whose account has none. */
export const CREWMATE = 'Crewmate'

/** The roster with each member's account name over the one the Game holds. */
export function namedMembers(
  members: readonly GameMemberRead[],
  names: Readonly<Record<string, string>> | undefined
): GameMemberRead[] {
  if (names === undefined) return [...members]
  return members.map(m => {
    const name = names[m.userId]
    if (name === undefined || name === m.displayName) return m
    const { unnamed: _unnamed, ...named } = m
    return { ...named, displayName: name }
  })
}

/** Each read a screen makes, by name. */
const ANSWERED_BY: Record<ReadName, Answer> = {
  // The roster, in join order, off the Game's snapshot.
  'games.members': {
    table: 'members',
    answer: held => (held as Member[]).map((member, i) => memberRead(member, i))
  },
  'safety.stopSign': { table: 'safety' },
  // Deltas append, so a reader sorts by `ts` (`feed.model.ts`).
  'changeLog.events': { table: 'events' },
  'crew.vitals': { table: 'crew' },
  // The Downtime checklist under way, or null.
  'downtime.run': {
    table: 'game',
    answer: held => (held as { downtime?: DowntimeRun }).downtime ?? null
  },
  'shelf.patternSharing': { table: 'sharing' }
}

/** What each read answers, as its screen reads it. */
type Reads = {
  'games.members': GameMemberRead[]
  'safety.stopSign': GameActResult<'safety.stopSign'>
  'changeLog.events': TableEvent[]
  'crew.vitals': CrewVitals | null
  'downtime.run': DowntimeRun | null
  'shelf.patternSharing': (PatternSharing & { appId: string })[]
}
export type ReadName = keyof Reads
export type ReadAnswer<N extends ReadName> = Reads[N]

/** The acts a screen sends a room, with the args it sends. */
type Acts = typeof GAME_SOCKET_ACTS & typeof ACCOUNT_SOCKET_ACTS
export type TableActName = keyof Acts
export type TableActArgs<N extends TableActName> = z.input<Acts[N]>
type TableActResult<N extends TableActName> = N extends GameActName
  ? Awaited<GameActResult<N>>
  : unknown

/** A Game's room, or the account room's (`gameId` null). */
function scopeOf(gameId: string | null): Scope {
  return gameId === null ? 'account' : gameScope(gameId)
}

/** Each answer made from a held record: stable between changes, for `useSyncExternalStore`. */
const made = new WeakMap<object, unknown>()

function answered(how: Answer, held: unknown): unknown {
  if (how.answer === undefined || held === null || typeof held !== 'object') return held
  if (!made.has(held)) made.set(held, how.answer(held))
  return made.get(held)
}

/** The read `name` from its room's record: undefined until the room's snapshot, or while skipped. */
export function useTableRead<N extends ReadName>(
  name: N,
  args: ReadArgs | 'skip'
): ReadAnswer<N> | undefined {
  const how = ANSWERED_BY[name]
  const given = args === 'skip' ? null : args
  const held = useSyncExternalStore(subscribeTableState, () => {
    if (given === null) return undefined
    return answered(how, readTableState(scopeOf(given.gameId ?? null), how.table))
  }) as ReadAnswer<N> | undefined
  useAwaited(given !== null && held === undefined)
  // A roster's names are read from the members' accounts, not the Game.
  const gameId = name === 'games.members' ? (given?.gameId ?? null) : null
  const names = useGamesQuery('games.names', gameId === null ? 'skip' : { gameId })
  return useMemo(
    () =>
      gameId === null || held === undefined
        ? held
        : (namedMembers(held as GameMemberRead[], names) as ReadAnswer<N>),
    [gameId, held, names]
  )
}

/**
 * The act `name`, sent to `gameId`'s room (the account room's when null);
 * refused offline. `waitMs` is how long it waits for a socket still opening.
 */
export function useTableAct<N extends TableActName>(
  name: N,
  gameId: string | null,
  waitMs?: number
): (args: TableActArgs<N>) => Promise<TableActResult<N>> {
  return useCallback(
    // A socket still opening is waited for (`roomReady`), as a unit write's is.
    async (args: TableActArgs<N>) => {
      const room = await roomReady(gameId, {
        standIns: false,
        ...(waitMs === undefined ? {} : { waitMs })
      })
      if (room === null) throw new WritesBlockedOffline()
      return (await room.act(name, args)) as TableActResult<N>
    },
    [name, gameId, waitMs]
  )
}
