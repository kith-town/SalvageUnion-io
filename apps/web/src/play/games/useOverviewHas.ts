/**
 * useOverviewHas: whether a Game's Overview has anything to say, so a Game
 * with nothing there opens on Party and shows no Overview tab. It has
 * something with a description, a session to come, a table that has played,
 * what Kith.town asks or says after one, a player who still needs a pilot, or a
 * Mediator with nobody else there yet. Undefined until that is known, or 2
 * seconds have passed. Once shown it stays for the visit: a player who brings
 * their pilot is not moved off the page as it lands. A room that drops changes
 * nothing.
 */

import { useState } from 'react'
import { useMyPerson } from '../../lib/auth/session'
import { todayDay } from '../../lib/formatDate'
import { useGameListing } from '../../replica/gameListing'
import type { GameCallResult } from '../../replica/roomCalls'
import { useTableRead } from '../../replica/useTable'
import { useSettled } from '../useSettled'
import { lastSession } from './lastSession.model'
import { useAlone } from './useAlone'
import type { KithSide } from './useKithSide'

type Game = NonNullable<GameCallResult<'games.get'>>

/** Whether Kith.town's last session leaves anything to do or read (`<st-after-session>`). */
const says = (after: NonNullable<NonNullable<KithSide>['table']>['after'] | undefined) =>
  after != null && (after.writeUrl ?? after.dateUrl ?? after.recap ?? after.next) !== null

function useHas(
  game: Game | null | undefined,
  kith: KithSide | null | undefined
): boolean | undefined {
  const ask = game ? { gameId: game._id } : 'skip'
  const events = useTableRead('changeLog.events', ask)
  const members = useTableRead('games.members', ask)
  const listing = useGameListing(game ? game._id : null)
  const alone = useAlone(game ? game._id : null, members)
  const viewerId = useMyPerson()
  if (!game) return undefined
  const today = todayDay()
  if (game.description || game.sessionDays?.some(day => day >= today)) return true
  if (events !== undefined && lastSession(events) !== null) return true
  if (says(kith?.table?.after)) return true
  if (events === undefined || members === undefined || listing === undefined) return undefined
  const me = members.find(member => member.userId === viewerId)
  if (me === undefined) return false
  if (me.mediator ? alone : !listing.pilots.some(pilot => pilot.ownerId === viewerId)) return true
  // Kith.town may still say they played.
  return kith === undefined || (me.mediator && alone === undefined) ? undefined : false
}

export function useOverviewHas(
  gameId: string,
  game: Game | null | undefined,
  kith: KithSide | null | undefined
): boolean | undefined {
  const has = useHas(game, kith)
  const settled = useSettled(has !== undefined, gameId)
  const [kept, setKept] = useState<{ gameId: string; has: boolean } | null>(null)
  const last = kept?.gameId === gameId ? kept.has : undefined
  // A room that drops takes its answers with it: the last one stands.
  const now = last === true ? true : (has ?? last ?? (settled ? true : undefined))
  if (now !== undefined && now !== last) setKept({ gameId, has: now })
  return now
}
