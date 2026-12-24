/**
 * The Stop Sign (Core Book p.13): anyone at a Campaign's table may show it, at
 * any time, with no reason asked, and the game pauses to talk out of character.
 *
 * It is the red button every Kith.town site floats at the foot of a page
 * (`kithtown/ui/stop-sign`), which asks once before it sends anything. The
 * root's `TableNotices` draws the one there is, on every page of a Campaign:
 * its own, its Prep, and the sheet of a unit in it. The band
 * (`StopBand`) says it is up on every page of the site; only the Mediator
 * may ask who showed it. Whoever did, or the table runner, may lift it.
 * Solo play has no table, so it has none.
 */

import { StopSign as KitStopSign } from 'kithtown/ui/react/stop-sign'
import { useRef } from 'react'
import { playSafetyCopy } from '../messages/play-safety'
import { Afloat } from '../shell/Afloat'
import { useStopSign } from './useStopSign'

/** Campaign `gameId`'s Stop Sign, or nothing while it loads. */
export function GameStopSign({
  gameId,
  gameName,
  runs
}: {
  gameId: string
  gameName: string
  /** The viewer mediates it: there is nobody else to be told who pressed. */
  runs: boolean
}) {
  const read = useStopSign(gameId)
  // While it reconnects the button stays as last read, its question open or not.
  const last = useRef(read)
  if (read !== null) last.current = read
  const sign = read ?? last.current
  if (sign === null) return null
  return (
    <Afloat>
      <KitStopSign
        data-print="hide"
        // On a phone or tablet, a strip of its own at the window's foot (`styles/afloat.css`).
        strip
        game={gameName}
        runs={runs}
        runner={playSafetyCopy('runner')}
        unavailable={sign.offline ? playSafetyCopy('offlineSayAloud') : undefined}
        // The viewer's own is up already: the band says so, with its Resume.
        busy={sign.pending || sign.mine}
        onStStop={sign.show}
      />
    </Afloat>
  )
}
