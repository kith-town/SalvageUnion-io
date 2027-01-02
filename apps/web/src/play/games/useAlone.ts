/**
 * useAlone: whether nobody is in a Campaign but its Mediator, those who joined on Kith.town and
 * have yet to sign in here included. Undefined until that is known.
 */

import { useGamesQuery } from '../../replica/roomCalls'

export function useAlone(
  gameId: string | null,
  members: readonly { mediator: boolean }[] | undefined
): boolean | undefined {
  const one = members === undefined ? undefined : members.length === 1 && !!members[0]?.mediator
  const waiting = useGamesQuery('games.waiting', one && gameId !== null ? { gameId } : 'skip')
  return one ? waiting && waiting.length === 0 : one
}
