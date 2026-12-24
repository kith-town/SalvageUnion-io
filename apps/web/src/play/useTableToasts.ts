/**
 * What someone else did that a screen says as a toast, a line that fades by
 * itself (play.md §5): a change to the viewer's own unit (r6 A3).
 */

import { useEffect, useMemo, useRef } from 'react'
import { toast } from '../components/index'
import { useOwnUnits } from '../lib/entities'
import { proseWords } from '../lib/proseWords'
import type { TableEvent } from '../rooms/game/events'
import { gamePilots } from './play.model'
import type { Heard } from './tableNotices.model'
import { doneToMine, nowHeard } from './tableToasts.model'

export function useTableToasts({
  events,
  viewerId,
  gameId,
  gameName
}: {
  events: readonly TableEvent[] | undefined
  viewerId: string
  gameId: string
  gameName: string
}): void {
  // The viewer's own units, as one value: an effect below reads them.
  const pilots = gamePilots(useOwnUnits('pilot'), gameId)
  const mineKey = [...pilots, ...useOwnUnits('mech')].map(unit => unit.id).join('\n')
  const ownIds = useMemo(() => new Set(mineKey.split('\n')), [mineKey])
  const heard = useRef<Heard | null>(null)
  useEffect(() => {
    if (events === undefined) return
    // An Undo still pending stands beside it.
    const mine = doneToMine(events, heard.current, viewerId, ownIds)
    if (mine !== null)
      toast(proseWords(mine.text), {
        id: `table-mine-${gameId}`,
        description: gameName,
        besideActions: true
      })
    heard.current = nowHeard(events, heard.current)
  }, [events, viewerId, gameId, gameName, ownIds])
}
