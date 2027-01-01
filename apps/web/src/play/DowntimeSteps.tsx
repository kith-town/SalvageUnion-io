/**
 * DowntimeSteps — one list of the Downtime checklist's steps, to tick: the
 * crew's on the Campaign's Party tab, a Pilot's on their own sheet
 * (docs/architecture/play.md §9).
 */

import type { DowntimeRun } from 'game-domain/rules/downtimeList'
import { CREW_STEPS, PILOT_STEPS, ticked } from 'game-domain/rules/downtimeList'
import { useRef, useState } from 'react'
import { Button, Checkbox } from '../components/index'
import { useServerAction } from '../lib/connection/useServerAction'
import { playDowntimeCopy } from '../messages/play-downtime'
import { useSync } from '../replica/syncContext'
import { useTableAct } from '../replica/useTable'
import type { CSSVarStyle } from '../styles/cssVars'

/** The way to the guide that says what each step is. */
export function DowntimeGuide() {
  return (
    <Button href="/guides/crawler-downtime/" variant="default" size="compact">
      {playDowntimeCopy('guide')}
    </Button>
  )
}

type Whose = { gameId: string; pilotId: string | null }

const LIST: CSSVarStyle = {
  '--su-grid-max': 2,
  '--su-grid-min': '16rem',
  '--su-grid-row-gap': '0px',
  listStyle: 'none',
  margin: 0,
  padding: 0
}

export function DowntimeSteps({ gameId, pilotId, run }: Whose & { run: DowntimeRun }) {
  const done = ticked(run, pilotId)
  return (
    <ul className="su-grid" style={LIST}>
      {(pilotId === null ? CREW_STEPS : PILOT_STEPS).map(step => (
        <li key={step.id}>
          <Step gameId={gameId} pilotId={pilotId} step={step} done={done.includes(step.id)} />
        </li>
      ))}
    </ul>
  )
}

/** One step: as pressed until the room has answered, then as the room has it. */
function Step({
  gameId,
  pilotId,
  step,
  done
}: Whose & { step: { id: string; name: string }; done: boolean }) {
  const { canWrite } = useSync()
  const [pressed, setPressed] = useState<boolean | null>(null)
  const tick = useServerAction(useTableAct('downtime.tick', gameId), {
    failure: playDowntimeCopy('couldNotTick'),
    toastId: 'downtime-tick'
  })
  const wanted = useRef(done)
  const sending = useRef(false)
  /** Sends the last press; one made while another is out waits for it, so they land in order. */
  const press = async (next: boolean) => {
    wanted.current = next
    setPressed(next)
    if (sending.current) return
    sending.current = true
    let sent: boolean
    do {
      sent = wanted.current
      await tick.run({ ...(pilotId === null ? {} : { pilotId }), step: step.id, done: sent })
    } while (wanted.current !== sent)
    sending.current = false
    setPressed(null)
  }
  return (
    <Checkbox
      checked={pressed ?? done}
      disabled={!canWrite}
      onChange={event => void press(event.target.checked)}
      words={step.name}
    />
  )
}
