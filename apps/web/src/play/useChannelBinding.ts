import { useGamesQuery } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import type { PlayBinding } from './channels.model'

/** The Discord channel a Game's Mediator bound (play.md §7): undefined while unknown, null when it has none. */
export function useChannelBinding(gameId: string): PlayBinding | null | undefined {
  const { status } = useSync()
  return useGamesQuery('channelBindings.current', status === 'live' ? { gameId } : 'skip') as
    | PlayBinding
    | null
    | undefined
}
