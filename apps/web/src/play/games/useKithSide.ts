/**
 * useKithSide — a Game's Kith.town side (ADR-070), for `GameKith` on its home.
 */

import { useEffect, useRef, useState } from 'react'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'

/** The Game's Kith side: its Kith table, or why there is none. */
export type KithSide = GameCallResult<'kith.table'>

/**
 * The Game's Kith side, read once when the page opens and again after its own
 * Kith answers, never on every room change: each read asks Kith, and a table at
 * play changes its rooms many times a minute. Undefined until read, null when the read
 * failed. The page
 * reads it above its tabs, so a player's Kith seat is kept on every tab and
 * coming back to Overview asks Kith nothing.
 */
export function useKithSide(gameId: string) {
  const [side, setSide] = useState<KithSide | null | undefined>(undefined)
  // Opened with no connection, the page asks once it is back.
  const away = useSync().status === 'offline'
  const read = useRef<string | null>(null)
  useEffect(() => {
    if (read.current === gameId) return
    read.current = null
    if (away) {
      setSide(null)
      return
    }
    let live = true
    roomCall('kith.table', { gameId }).then(
      answer => {
        if (live) {
          read.current = gameId
          setSide(answer)
        }
        // A seated player's pilot goes on their Kith seat, after the table is drawn.
        if (answer.table?.member) void roomCall('kith.character', { gameId }).catch(() => undefined)
      },
      // Not in the Game, or the call failed: no section to show.
      () => live && setSide(null)
    )
    return () => {
      live = false
    }
  }, [gameId, away])
  return [side, setSide] as const
}
