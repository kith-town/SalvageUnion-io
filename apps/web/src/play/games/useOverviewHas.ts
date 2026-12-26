/**
 * useOverviewHas: whether a Game's Overview has anything to say, so a Game
 * with nothing there opens on Party and shows no Overview tab. It has
 * something with a description, a session to come, a table that has played, or
 * a player who still needs a pilot. Undefined until that is known, or 2 seconds
 * have passed. Once shown it stays for the visit: a player who brings their
 * pilot is not moved off the page as it lands. A room that drops changes nothing.
 */

import { useState } from 'react'
import { useMyPerson } from '../../lib/auth/session'
import { todayDay } from '../../lib/formatDate'
import { useGameListing } from '../../replica/gameListing'
import type { GameCallResult } from '../../replica/roomCalls'
import { useTableRead } from '../../replica/useTable'
import { useSettled } from '../useSettled'
import { lastSession } from './lastSession.model'

type Game = NonNullable<GameCallResult<'games.get'>>

function useHas(game: Game | null | undefined): boolean | undefined {
  const ask = game ? { gameId: game._id } : 'skip'
  const events = useTableRead('changeLog.events', ask)
  const members = useTableRead('games.members', ask)
  const listing = useGameListing(game ? game._id : null)
  const viewerId = useMyPerson()
  if (!game) return undefined
  const today = todayDay()
  if (game.description || game.sessionDays?.some(day => day >= today)) return true
  if (events !== undefined && lastSession(events) !== null) return true
  if (events === undefined || members === undefined || listing === undefined) return undefined
  const me = members.find(member => member.userId === viewerId)
  return (
    me !== undefined && !me.mediator && !listing.pilots.some(pilot => pilot.ownerId === viewerId)
  )
}

export function useOverviewHas(gameId: string, game: Game | null | undefined): boolean | undefined {
  const has = useHas(game)
  const settled = useSettled(has !== undefined, gameId)
  const [kept, setKept] = useState<{ gameId: string; has: boolean } | null>(null)
  const last = kept?.gameId === gameId ? kept.has : undefined
  // A room that drops takes its answers with it: the last one stands.
  const now = last === true ? true : (has ?? last ?? (settled ? true : undefined))
  if (now !== undefined && now !== last) setKept({ gameId, has: now })
  return now
}
