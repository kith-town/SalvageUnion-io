/**
 * useKithSide — a Game's Kith.town side (ADR-070), for its Kith.town tab (`GameKith`).
 */

import { useEffect, useRef, useState } from 'react'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'

/** The Game's Kith side: its Kith table, or why there is none. */
export type KithSide = GameCallResult<'kith.table'>

/** How often an open page reads its Kith side again, while it is looked at. */
const ASKED_AGAIN_MS = 60_000

/** How long a new Game's Kith.town setup may take, its one retry included. */
const SET_UP_BY_MS = 8_000

/**
 * The Game's Kith side, read when the page opens, after its own Kith answers,
 * as the reader comes back to the page and once a minute while they look at it
 * (the schedule changes on Kith.town meanwhile), never on every room change:
 * each read asks Kith, and a table at play changes its rooms many times a
 * minute. One not on Kith yet is read once more, shortly: a Game just made is linked
 * after New Game has answered. Undefined until read, null when the read failed;
 * asked nothing while `gameId` is null. The page
 * reads it above its tabs, so a player's Kith seat is kept on every tab and
 * opening Kith.town's asks Kith nothing.
 */
export function useKithSide(gameId: string | null) {
  const [side, setSide] = useState<KithSide | null | undefined>(undefined)
  // Opened with no connection, the page asks once it is back.
  const away = useSync().status === 'offline'
  const read = useRef<string | null>(null)
  const [tries, setTries] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failed read
  useEffect(() => {
    if (gameId === null || read.current === gameId) return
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
      // Not in the Game, or the call failed: it is asked again below.
      () => live && setSide(null)
    )
    return () => {
      live = false
    }
  }, [gameId, away, tries])
  // A read that failed is made again on the same clock, and as the reader comes back.
  const failed = side === null && gameId !== null && !away
  useEffect(() => {
    if (!failed) return
    const again = () => {
      if (document.visibilityState === 'visible') setTries(n => n + 1)
    }
    const timer = setInterval(again, ASKED_AGAIN_MS)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', again)
    }
  }, [failed])
  // The side on the page, so one read before an answer was saved never replaces that answer.
  const held = useRef(side)
  held.current = side
  // Of two reads at once, the newer has the schedule as it stands.
  const asks = useRef(0)
  const wasAway = useRef(false)
  const isRead = side !== undefined && side !== null
  const hidden = side?.hidden === true
  const settingUp = side?.why === 'setup'
  useEffect(() => {
    if (away && isRead) wasAway.current = true
    if (gameId === null || !isRead || away) return
    let live = true
    const again = () => {
      if (document.visibilityState !== 'visible') return
      const before = held.current
      const ask = ++asks.current
      roomCall('kith.table', { gameId }).then(
        answer => {
          if (!live || held.current !== before || asks.current !== ask) return
          // Kith.town away for a moment takes nothing off the page.
          if (answer.why === 'away' && before?.table) return
          setSide(answer)
          // The table came only now: the player's pilot goes on their seat, as on opening.
          if (answer.table?.member && !before?.table?.member)
            void roomCall('kith.character', { gameId }).catch(() => undefined)
        },
        () => undefined
      )
    }
    // Back from no connection, what was missed is asked for at once.
    if (wasAway.current) again()
    wasAway.current = false
    // Hidden, there is nothing to keep up: only the reader coming back asks whether it still is.
    const timer = hidden ? undefined : setInterval(again, ASKED_AGAIN_MS)
    const soon = settingUp ? setTimeout(again, SET_UP_BY_MS) : undefined
    document.addEventListener('visibilitychange', again)
    return () => {
      live = false
      clearInterval(timer)
      clearTimeout(soon)
      document.removeEventListener('visibilitychange', again)
    }
  }, [gameId, isRead, hidden, settingUp, away])
  return [side, setSide] as const
}
