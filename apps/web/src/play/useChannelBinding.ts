import { useGamesQuery } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import type { PlayBinding } from './channels.model'

/** A Game's bound Discord channel (play.md §7): undefined while unknown, null when it has none. */
export function useChannelBinding(gameId: string): PlayBinding | null | undefined {
  const { status } = useSync()
  const bound = useGamesQuery('channelBindings.current', status === 'live' ? { gameId } : 'skip') as
    | PlayBinding
    | null
    | undefined
  return bound?.own === true ? null : bound
}
