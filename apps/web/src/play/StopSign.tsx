/**
 * The Stop Sign (Core Book p.13): anyone at a Campaign's table may show it, at
 * any time, with no reason asked, and the game pauses to talk out of character.
 *
 * It is the red button every Kith.town site floats at the foot of a page
 * (`kithtown/ui/stop-sign`), which asks once before it sends anything. The
 * root's `TableNotices` draws the one there is, on every page of a Campaign:
 * its own, Mediate, Play, and the sheet of a unit in it. The strip
 * (`GameNotices`) says it is up on every screen of the app; only the Mediator
 * may ask who showed it. Whoever did, or the table runner, may lift it.
 * Solo play has no table, so it has none.
 */

import { StopSign as KitStopSign } from 'kithtown/ui/react/stop-sign'
import { useRef, useState } from 'react'
import { Button } from '../components/index'
import { playSafetyCopy } from '../messages/play-safety'
import { Afloat } from '../shell/Afloat'
import type { StopSign } from './useStopSign'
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
        game={gameName}
        runs={runs}
        runner={playSafetyCopy('runner')}
        unavailable={sign.offline ? playSafetyCopy('offlineSayAloud') : undefined}
        // The viewer's own is up already: the strip says so, with its Resume.
        busy={sign.pending || sign.mine}
        onStStop={sign.show}
      />
    </Afloat>
  )
}

/** The strip's controls while the sign is up: Resume for who may lift it, and who showed it. */
export function StopSignActions({ sign }: { sign: StopSign }) {
  return (
    <>
      {sign.mayLift && (
        <Button size="compact" disabled={!sign.canWrite || sign.pending} onClick={sign.lift}>
          {playSafetyCopy('resume')}
        </Button>
      )}
      {sign.by !== undefined && <WhoShowedIt by={sign.by} />}
    </>
  )
}

/** Who showed the sign, for the Mediator alone, on a press: the table may see their screen. */
function WhoShowedIt({ by }: { by: string }) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <span role="status">{shown ? playSafetyCopy('shownBy', { name: by }) : ''}</span>
      <Button size="compact" onClick={() => setShown(now => !now)}>
        {playSafetyCopy(shown ? 'hideWho' : 'showWho')}
      </Button>
    </>
  )
}
