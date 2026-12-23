/**
 * PlayDowntimeColumn — the Actions column while Downtime runs (play.md §6): the ten guide
 * steps (Tally Salvage … Prepare for the next Salvage Run) as a track, the
 * current step as one box (`PlayDowntimeStep`), then the Downtime actions on
 * hand and the field actions collapsed below them.
 *
 * Solo (or for the Game's Mediator) the track puts Downtime on any step
 * (`setStep`, `PlayDowntimeTrack`); for a player in a Game it only shows
 * where the table is; when the Mediator moves it past a step this pilot left
 * unfinished, the player is told which (r5 A3). The heading is a Slab,
 * so the step box and every row stay level 1 (play.md §12).
 */

import { currentDowntimeStep, isUpkeepStep, UPKEEP_STEP_NAME } from 'game-domain/rules/downtime'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Slab, toast } from '../components/index'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import { PlayAwayGroup, PlayEntryList, PlayOrphanResolve } from './PlayActionsList'
import { PlayDowntimeStep } from './PlayDowntimeStep'
import { PlayDowntimeTrack } from './PlayDowntimeTrack'
import { splitOnHand } from './playActions.model'
import { leftOnMove, skippedSteps, stepNames } from './playDowntime.model'
import type { Play } from './situation.model'
import { clearTradeRolls } from './tradeRoll.model'
import type { PlayActions } from './usePlayActions'

/** The equipment step's picker, loaded once it is asked for (the sheet route's bundle budget). */
const PilotEquipmentChooser = lazy(() =>
  import('../build/sheet/PilotAbilityTrainer').then(m => ({ default: m.PilotEquipmentChooser }))
)

export function PlayDowntimeColumn({ play, actions }: { play: Play; actions: PlayActions }) {
  const { steps, index: idx, step, count } = currentDowntimeStep(play.downtime.downtime.stepIndex)
  const setStep = play.downtime.setStep
  // Held here, over the steps: the Mediator moving on never closes it mid-choice.
  const [choosing, setChoosing] = useState(false)
  const bayOwed = !play.downtime.locked && play.downtime.downtime.bayOwed === true
  const { onHand, away } = splitOnHand(actions.entries)
  // Walked past without applying what it previewed: skipped, never done (r4 A6).
  const skipped = skippedSteps({
    steps,
    upTo: idx - 1,
    taken: play.downtime.doneSteps,
    pilot: actions.pilot,
    mech: actions.mech,
    crawler: actions.crawler,
    pilotCrawlerTl: actions.crawlerTechLevel,
    upkeep: { spent: play.downtime.downtime.upkeepSpent, canPay: !play.downtime.locked }
  })

  // In a Game, a move on by the Mediator past a step left unfinished is said to the player.
  const was = useRef(idx)
  const moverIsMe = !play.downtime.locked
  const leftKey = skipped.join(',')
  useEffect(() => {
    const from = was.current
    was.current = idx
    if (moverIsMe) return
    const left = leftOnMove(from, idx, leftKey === '' ? [] : leftKey.split(',').map(Number))
    if (left.length === 0) return
    toast(playCopy('leftUnfinished', { steps: stepNames(steps, left) }), {
      id: `downtime-left-${idx}`
    })
  }, [idx, moverIsMe, leftKey, steps])

  // The Trading Bay's roll is this Downtime's: let go when it ends (r8 D3).
  useEffect(() => clearTradeRolls, [])

  return (
    <>
      <Slab as="h2" label={playCopy('downtimeStepOf', { value: idx + 1, count })} flush />
      <PlayDowntimeTrack
        steps={steps}
        current={idx}
        onStep={setStep}
        canWrite={play.canWrite}
        skipped={skipped}
      />
      {skipped.length > 0 && (
        <p className="su-play-resolve__note">
          {playCopy('skippedSteps', { steps: stepNames(steps, skipped) })}
        </p>
      )}
      {/* Whoever runs the Downtime picks the Bay; a Game's player is not told of it. */}
      {bayOwed && !isUpkeepStep(idx) && (
        <p className="su-play-act__need">
          {playDowntimeCopy('bayStillOwed', { upkeepStepName: UPKEEP_STEP_NAME })}
        </p>
      )}
      {step && (
        <PlayDowntimeStep
          key={idx}
          play={play}
          actions={actions}
          step={step}
          stepIndex={idx}
          stepCount={count}
          steps={steps}
          onChooseEquipment={() => setChoosing(true)}
        />
      )}
      {choosing && actions.pilot !== null && (
        <Suspense fallback={null}>
          <PilotEquipmentChooser
            pilot={actions.pilot}
            techLevel={actions.crawlerTechLevel}
            onClose={() => setChoosing(false)}
          />
        </Suspense>
      )}
      <PlayOrphanResolve actions={actions} />
      <Slab label={playCopy('downtimeActions')} flush />
      <PlayEntryList
        entries={onHand}
        play={play}
        actions={actions}
        label={playCopy('downtimeActions')}
      />
      <PlayAwayGroup
        title={playCopy('fieldActions')}
        entries={away}
        play={play}
        actions={actions}
      />
    </>
  )
}
