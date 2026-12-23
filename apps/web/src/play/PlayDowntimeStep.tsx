/**
 * PlayDowntimeStep — the current Downtime step as one level-1 box (play.md §6): the step's name, who moves the table on, and exactly what
 * the step will apply (`playDowntime.model.ts`), each line untickable
 * (ADR-007), then Skip and Apply & mark done.
 *
 *  - **In a Game** the step is the Game's: the Mediator advances it
 *    ("Mediator advances · 2 of 4 done"), a player is done once they take the
 *    step (applied, skipped or marked done) and has no Next step.
 *  - **Solo** the player runs it ("You run it"): the way on reads "Apply and
 *    go on" where the step proposes numbers, and applies them (with Undo)
 *    before it moves on; "Skip this step" is the small link beside it (r7 D1,
 *    `DOWNTIME_FORWARD`). The last step ends Downtime.
 *
 * Either way the step is one batch with stable ids (`markStepDone`, ADR-063
 * §6) carrying what it applies to the pilot and the mech's share, so the
 * mech is never repaired twice for one step. A taken step
 * never offers Apply or Skip again, so a reload or the Mediator's Back never
 * applies a step twice (Train's +1 TP). The step is per pilot: a member
 * running two pilots takes it for each, and is done once both have. A taken
 * step lists the changes it made ("TP 0→1"), kept as they were applied, never
 * the plan for a next time; after a reload it says Done and lists none.
 *
 * Upkeep is paid once per Downtime: its draw is the run's one Upkeep op
 * (`claim`), so a second press changes nothing. Process Nanites (the Craft
 * step, with a Nanite Processing Bay) goes to whoever pays Upkeep, and is the
 * run's one Nanites op the same way (`processDowntimeNanites`).
 * Restore never confirms: its patches only heal, repair and recharge (ADR-007).
 *
 * End Downtime with a step walked past unapplied (`skippedSteps`) asks first (r4 A6).
 * What it applies lands on the Feed as a change (`recordPlayChange`). Inside the box, the lines are plain content (labels and Stat chips), never
 * a box of their own (play.md §12).
 */

import {
  downtimeMechPatch,
  downtimePilotPatch,
  EQUIPMENT_STEP_NAME,
  isSeatFreeStep,
  isTallyStep,
  isUpkeepStep,
  UPKEEP_STEP_NAME
} from 'game-domain/rules/downtime'
import { lazy, Suspense, useState } from 'react'
import type { RefObjectGuideStep } from 'salvageunion-reference'
import { ConfirmDialog } from '../components/app'
import { Badge, Button, Content, capsLabel, TitledBox, toast } from '../components/index'
import { rollD20 } from '../lib/dice'
import { useStanding } from '../lib/useStanding'
import { loadoutTurn, pilotTurn, stepInTurn } from '../lib/writeInTurn'
import { componentsCopy } from '../messages/components'
import { playCopy } from '../messages/play'
import { playDowntimeCopy } from '../messages/play-downtime'
import { restoreTechLevel } from './chassisRepair.model'
import { DowntimeStepNav } from './DowntimeStepNav'
import { DOWNTIME_FORWARD } from './downtimeRulings.model'
import { mechTakeBack, pilotTakeBack, takeStepBack } from './downtimeUndo.model'
import { PlayChassisRepair } from './PlayChassisRepair'
import { PlanLineItem } from './PlayDowntimeLine'
import type { PlanChip, PlanLine } from './playDowntime.model'
import {
  carriedScrap,
  healAgainPatch,
  isTradeStep,
  mechBayOf,
  medBayOf,
  restoreAgainLine,
  restoreLead,
  skippedSteps,
  stepNames,
  stepPlan,
  stepsFor,
  untickedLines
} from './playDowntime.model'
import { naniteDiceInTheAir, processDowntimeNanites } from './playNanites.model'
import { recordPlayChange } from './playRolls.model'
import type { Settling } from './playUpkeep.model'
import { payDowntimeUpkeep } from './playUpkeep.model'
import type { Play } from './situation.model'
import { makeCrawlerHref } from './units.model'
import type { PlayActions } from './usePlayActions'

/** The Trade step's roll and wares, loaded once the step is up (the sheet route's bundle budget). */
const TradeStepBay = lazy(() =>
  import('./PlayDowntimeCraftTrade').then(m => ({ default: m.TradeStepBay }))
)

/** The Upkeep step's upgrade, repairs and Deterioration, loaded the same way. */
const PlayCrawlerWorks = lazy(() =>
  import('./PlayCrawlerWorks').then(m => ({ default: m.PlayCrawlerWorks }))
)

/** The equipment step's press, loaded the same way. */
const PlayDowntimeEquipment = lazy(() =>
  import('./PlayDowntimeEquipment').then(m => ({ default: m.PlayDowntimeEquipment }))
)

/** The caption over the step's quoted text where the step's own line says otherwise (r6 D7). */
const GENERAL_RULE = capsLabel()

type PlayDowntimeStepProps = {
  play: Play
  actions: PlayActions
  step: RefObjectGuideStep
  stepIndex: number
  stepCount: number
  /** Every step of the Downtime, for End Downtime's list of the skipped ones. */
  steps: readonly RefObjectGuideStep[]
  /** Opens the pilot's equipment picker (Obtain Pilot Equipment). */
  onChooseEquipment: () => void
}

export function PlayDowntimeStep({
  play,
  actions,
  step,
  stepIndex,
  stepCount,
  steps,
  onChooseEquipment
}: PlayDowntimeStepProps) {
  const { downtime } = play
  const inGame = play.target.gameId !== null
  const { pilot, mech, crawler, store } = actions
  const canPay = !downtime.locked
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set())
  const [claimedHere, setClaimedHere] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // The changes this step made, as they read when it applied them.
  const [applied, setApplied] = useState<readonly PlanLine[]>([])

  const planInput = {
    stepName: step.name,
    pilot,
    mech,
    crawler,
    pilotCrawlerTl: actions.crawlerTechLevel,
    upkeep: {
      spent: downtime.downtime.upkeepSpent,
      canPay,
      deteriorated: downtime.downtime.deteriorated
    }
  }
  const plan = stepPlan(planInput)
  const unticked = untickedLines(plan, toggled)
  const applicable = plan.filter(line => line.skippable)
  // Why a hurt pilot cannot heal, said first, with its page (r6 D7).
  const lead = restoreLead(planInput)
  // A Game's step with nothing for this seat counts as done for it (r6 D2).
  const seatFree = inGame && isSeatFreeStep(stepIndex)
  // Tally Salvage: the Scrap this pilot carries home, one press into the crawler (r6 D1).
  const carried = isTallyStep(stepIndex) ? carriedScrap(pilot, mech) : null
  // What this press moved, by Tech Level, and into whose pool (r8 D2).
  const [moved, setMoved] = useState<{ chips: PlanChip[]; crawler: string } | null>(null)
  const canMove =
    moved === null && carried !== null && crawler !== null && downtime.moveScrap !== null
  // Nothing carried: never the book's paper-sheet paragraphs (r7 D3); one
  // line says so until the step is taken, never once the Scrap has moved (r8 D2).
  const tallyEmpty = isTallyStep(stepIndex) && pilot !== null && carried === null
  const members = downtime.downtime.members
  const doneCount = downtime.downtime.completedBy.filter(m =>
    members.some(member => member.userId === m.userId)
  ).length
  // This pilot's step is taken (applied, skipped or marked done): never offered again this Downtime.
  const claimed = claimedHere || (downtime.doneSteps?.includes(stepIndex) ?? false)
  const nothingToTally = tallyEmpty && moved === null && !claimed
  // Trade solo: the roll the step names is offered here (r8 D3); in a Game
  // the Mediator rolls it (p.223). With no crawler, what one adds, and the way to one.
  const trade = isTradeStep(step.name) && !inGame && pilot !== null
  const tradeHere = trade && crawler !== null ? crawler : null
  const tradeNeedsCrawler = trade && crawler === null
  // Taken, a line that states a change (`steps`) is the one made; a line that
  // reads a state (Upkeep, Nanites) stays live.
  // Restore taken with no Med Bay: why the HP stays, and solo, once a crawler
  // has one, the healing as a second run of the same step (r5 A12).
  const [healedAgain, setHealedAgain] = useState(false)
  const again = claimed && !healedAgain ? restoreAgainLine(planInput) : null
  const canHealAgain = again?.skippable === true && !inGame && downtime.healAgain !== null
  const shown = claimed
    ? [
        ...plan.filter(line => line.steps.length === 0),
        ...applied.filter(line => again === null || line.key !== 'pilot'),
        ...(again !== null && (canHealAgain || !again.skippable) ? [again] : [])
      ]
    : plan
  // Taking the step, one way or the other: a second press waits for the answer.
  const [taking, setTaking] = useState(false)
  const off = !play.canWrite || taking
  // Solo, the way on applies what the step proposes; skipping is the small link (r7 D1).
  const pending = !inGame && !claimed && applicable.length > 0 && !canMove
  // With every line left off the way on takes nothing, so the step stays open to come back to.
  const noneTicked = applicable.every(line => unticked.has(line.key))
  const forwardApplies = pending && DOWNTIME_FORWARD === 'apply' && !noneTicked
  const forward = !pending
    ? undefined
    : forwardApplies
      ? playDowntimeCopy('applyAndGoOn')
      : playDowntimeCopy('skipStepN', { n: stepIndex + 1 })
  // End Downtime with steps walked past unapplied asks first (r4 A6), as
  // leaving mid-way does (`useSituationMoves`).
  const bayOwed = canPay && downtime.downtime.bayOwed === true
  const [ending, setEnding] = useState<readonly number[] | null>(null)
  function end() {
    const skipped = skippedSteps({
      steps,
      upTo: stepIndex,
      // This step, taken a moment ago, may not have been read back yet.
      taken: [...(downtime.doneSteps ?? []), ...(claimed ? [stepIndex] : [])],
      pilot,
      mech,
      crawler,
      pilotCrawlerTl: actions.crawlerTechLevel,
      upkeep: { spent: downtime.downtime.upkeepSpent, canPay }
    })
    if (!bayOwed && (pilot === null || skipped.length === 0)) play.endDowntime()
    else setEnding(skipped)
  }

  function toggle(key: string) {
    const next = new Set(toggled)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setToggled(next)
  }

  /**
   * Take the step for this pilot, with what it applies to them and their
   * mech (one batch). False when it was already done (another tab, before a
   * reload, before a Back) or the write was refused: apply nothing more.
   */
  async function take(
    pilotPatch: Record<string, unknown>,
    mechShare?: { id: string; patch: Record<string, unknown> }
  ): Promise<boolean> {
    if (downtime.markStepDone === null) return false
    const ok = await downtime.markStepDone(stepIndex, pilotPatch, mechShare)
    if (ok) setClaimedHere(true)
    else setNote(playCopy('stepAlreadyDone'))
    return ok
  }

  const once = (press: () => Promise<boolean>) => {
    setTaking(true)
    return press().finally(() => setTaking(false))
  }

  /** Skip the step, or mark one with nothing to apply done: the step op, applying nothing. */
  const skip = () => once(() => take({}))

  /** The Med Bay's healing, for a Restore taken before there was one: its own op, once. */
  async function healAgain() {
    const { healAgain: heal } = downtime
    if (pilot === null || heal === null) return
    const ok = await inPilotTurn(() => {
      const now = store.get('pilot', pilot.id) ?? pilot
      return heal(stepIndex, healAgainPatch(now, crawler, actions.crawlerTechLevel))
    })
    setHealedAgain(true)
    if (ok) recordPlayChange(`${step.name} · ${pilot.name}`)
    setNote(playCopy(ok ? 'appliedTo' : 'stepAlreadyDone', { what: pilot.name }))
  }

  /** Move the carried Scrap into the crawler; the room takes the step with it. */
  async function moveScrap() {
    if (pilot === null || crawler === null || carried === null || downtime.moveScrap === null)
      return
    const ok = await downtime.moveScrap({
      pilotId: pilot.id,
      mechId: mech?.id ?? null,
      crawlerId: crawler.id
    })
    if (!ok) return
    setClaimedHere(true)
    recordPlayChange(
      `${step.name} · ${playCopy('movedScrapTo', { count: carried.count, crawler: crawler.name })}`
    )
    setMoved({ chips: carried.chips, crawler: crawler.name })
  }

  const ticked = (key: string) =>
    plan.some(l => l.key === key && l.skippable && !unticked.has(l.key))
  /** Pay the step's Upkeep and process its Nanites, those ticked: what came of them, and whether all settled. */
  async function settleClaims(): Promise<Settling> {
    const { runId = '' } = downtime.downtime
    const works = { crawler, store, claim: downtime.claim }
    const answers = [
      ...(ticked('upkeep') ? [await payDowntimeUpkeep(works)] : []),
      ...(ticked('nanites')
        ? [await processDowntimeNanites({ ...works, rollD20, label: step.name, runId })]
        : [])
    ]
    const said = answers.flatMap(answer => answer.said ?? []).join(' ')
    return { said: said || null, settled: answers.every(answer => answer.settled) }
  }

  /** Once the pilot's marks and injuries on their way have landed; the next wait for it. */
  const inPilotTurn = <T,>(write: () => Promise<T>) =>
    pilot ? stepInTurn(pilotTurn(pilot.id), write) : write()
  /** And once the marks on the mech's parts have: Restore writes them whole. */
  const inMechTurn = <T,>(write: () => Promise<T>) =>
    mech ? stepInTurn(loadoutTurn(mech.id), write) : write()
  // The step may move on, or the screen close, while the Nanites' dice are in the air.
  const standing = useStanding(play.canWrite ? applyNow : null)
  const apply = () =>
    once(async () => {
      if (ticked('nanites')) await naniteDiceInTheAir(crawler, store)
      const now = standing.current
      return now !== null && inPilotTurn(() => inMechTurn(now))
    })
  async function applyNow(): Promise<boolean> {
    const steps = stepsFor(plan, unticked)
    const applied: string[] = []
    const freshPilot = pilot ? (store.get('pilot', pilot.id) ?? pilot) : null
    const pilotPatch = freshPilot
      ? downtimePilotPatch(freshPilot, medBayOf(crawler), steps, actions.crawlerTechLevel)
      : {}
    const freshMech = mech ? (store.get('mech', mech.id) ?? mech) : null
    const mechPatch = freshMech
      ? downtimeMechPatch(
          freshMech,
          freshPilot?.abilities,
          restoreTechLevel(crawler, actions.crawlerTechLevel),
          steps,
          mechBayOf(crawler)
        )
      : {}
    const mechShare =
      freshMech && Object.keys(mechPatch).length > 0
        ? { id: freshMech.id, patch: mechPatch }
        : undefined
    // The crawler's part first: one that did not go leaves the step to take again.
    const crawlerPart = await settleClaims()
    if (!crawlerPart.settled) {
      setNote(crawlerPart.said)
      return false
    }
    if (!(await take(pilotPatch, mechShare))) {
      if (crawlerPart.said) setNote(`${crawlerPart.said} ${playCopy('stepAlreadyDone')}`)
      return false
    }
    // What it changed says itself with Undo, as every change of a live number does (r7 D1).
    offerUndo(
      freshPilot && pilotTakeBack(freshPilot, pilotPatch),
      freshMech && mechTakeBack(freshMech, mechPatch)
    )
    setApplied(plan.filter(l => l.steps.length > 0 && l.skippable && !unticked.has(l.key)))
    if (freshMech && mechShare) applied.push(freshMech.name)
    if (freshPilot && Object.keys(pilotPatch).length > 0) applied.push(freshPilot.name)
    // What was applied lands on the Feed as a change (play.md §8).
    if (applied.length > 0) recordPlayChange(`${step.name} · ${applied.join(', ')}`)
    setNote(
      [
        applied.length > 0 ? playCopy('appliedTo', { what: applied.join(' and ') }) : null,
        crawlerPart.said
      ]
        .filter(Boolean)
        .join(' ') || playCopy('nothingToApply')
    )
    return true
  }

  /** The step's Undo: what it did to the pilot and the mech taken back. */
  function offerUndo(
    pilotBack: ReturnType<typeof pilotTakeBack>,
    mechBack: ReturnType<typeof mechTakeBack>
  ) {
    if (pilotBack === null && mechBack === null) return
    toast(playDowntimeCopy('stepApplied', { step: step.name }), {
      id: `downtime-step:${stepIndex}`,
      action: {
        label: componentsCopy('undo'),
        onClick: () => {
          takeStepBack(store, pilotBack, mechBack)
          recordPlayChange(playDowntimeCopy('stepUndone', { step: step.name }))
        }
      }
    })
  }

  /** Solo forward (r7 D1): apply the step, then on to the next. */
  async function applyAndGoOn() {
    if (await apply()) downtime.advance()
  }

  /** Solo "Skip this step": taken with nothing applied, then on to the next. */
  async function skipAndGoOn() {
    if (await skip()) downtime.advance()
  }

  const chip = inGame ? (
    <Badge shape="stamp" surface="inverse" size="mini">
      {playCopy('mediatorAdvancesOfDone', { doneCount, count: members.length })}
    </Badge>
  ) : (
    <Badge shape="stamp" surface="inverse" size="mini">
      {playCopy('youRunIt')}
    </Badge>
  )

  return (
    <TitledBox title={step.name} as="section" chips={chip}>
      {lead && <p className="su-play-act__need">{lead}</p>}
      {moved !== null ? (
        <ul className="su-play-dt-lines" aria-label={playDowntimeCopy('scrapMoved')}>
          <PlanLineItem
            line={{
              key: 'scrap',
              title: playDowntimeCopy('intoScrapPool', { crawler: moved.crawler }),
              chips: moved.chips,
              steps: [],
              skippable: false
            }}
            ticked
            onToggle={() => undefined}
            disabled
            crawlerHref={null}
          />
        </ul>
      ) : (
        carried !== null &&
        pilot !== null && (
          <ul className="su-play-dt-lines" aria-label={playCopy('carriedScrap')}>
            <PlanLineItem
              line={{
                key: 'scrap',
                title: playCopy('carriedScrap'),
                chips: carried.chips,
                steps: [],
                skippable: false,
                ...(crawler === null
                  ? { note: playCopy('scrapNeedsACrawler'), needsCrawler: true }
                  : {})
              }}
              ticked
              onToggle={() => undefined}
              disabled
              crawlerHref={inGame ? null : makeCrawlerHref(pilot.id)}
            />
          </ul>
        )
      )}
      {nothingToTally && (
        <p className="su-play-resolve__note">{playDowntimeCopy('nothingToTally')}</p>
      )}
      {carried !== null || tallyEmpty ? null : shown.length > 0 ? (
        <>
          {/* The ticks the words promise: said only where a line has one (r6 D2). */}
          {!claimed && applicable.length > 0 && (
            <p className="su-play-resolve__note">{playCopy('appliesEachLineCanBe')}</p>
          )}
          <ul className="su-play-dt-lines" aria-label={playCopy(claimed ? 'applied' : 'willApply')}>
            {shown.map(line => (
              <PlanLineItem
                key={line.key}
                line={line}
                ticked={!unticked.has(line.key)}
                onToggle={() => toggle(line.key)}
                disabled={claimed}
                crawlerHref={inGame ? null : makeCrawlerHref(pilot?.id ?? null)}
              />
            ))}
          </ul>
        </>
      ) : tradeHere !== null ? (
        <Suspense fallback={null}>
          <TradeStepBay
            crawler={tradeHere}
            store={store}
            rollFor={actions.rollFor}
            canWrite={play.canWrite}
          />
        </Suspense>
      ) : tradeNeedsCrawler ? (
        <div className="su-play-resolve">
          <p className="su-play-act__need">{playDowntimeCopy('tradeNeedsACrawler')}</p>
          <Button size="mini" href={makeCrawlerHref(pilot?.id ?? null)}>
            {playCopy('makeAUnionCrawler')}
          </Button>
        </div>
      ) : step.content && step.content.length > 0 ? (
        <>
          {lead && <p className={GENERAL_RULE}>{playCopy('generalRule')}</p>}
          <Content body={step.content} grouped />
        </>
      ) : null}
      {claimed && <PlayChassisRepair input={planInput} store={store} canWrite={play.canWrite} />}
      {step.name === EQUIPMENT_STEP_NAME && pilot !== null && crawler !== null && (
        <Suspense fallback={null}>
          <PlayDowntimeEquipment
            crawler={crawler}
            onChoose={onChooseEquipment}
            canWrite={play.canWrite}
          />
        </Suspense>
      )}
      {isUpkeepStep(stepIndex) && canPay && crawler !== null && (
        <Suspense fallback={null}>
          <PlayCrawlerWorks
            crawler={crawler}
            store={store}
            rollFor={actions.rollFor}
            downtime={downtime}
            canWrite={play.canWrite}
          />
        </Suspense>
      )}
      {note && (
        <p className="su-play-resolve__note" aria-live="polite">
          {note}
        </p>
      )}
      <div className="su-play-dt-controls">
        {canMove ? (
          <>
            {!claimed && (
              <Button size="compact" onClick={() => void skip()} disabled={off}>
                {playCopy('skip')}
              </Button>
            )}
            <Button
              size="compact"
              variant="primary"
              onClick={() => void moveScrap()}
              disabled={off}
            >
              {playCopy('moveToTheCrawler')}
            </Button>
          </>
        ) : claimed ? (
          <>
            <span className="su-play-act__state">{playCopy('done')}</span>
            {canHealAgain && (
              <Button size="compact" onClick={() => void healAgain()} disabled={off}>
                {playCopy('healAtTheMedBay')}
              </Button>
            )}
          </>
        ) : forwardApplies ? (
          <Button size="compact" variant="ghost" onClick={() => void skipAndGoOn()} disabled={off}>
            {playDowntimeCopy('skipThisStep')}
          </Button>
        ) : applicable.length > 0 && (inGame || DOWNTIME_FORWARD !== 'apply') ? (
          <>
            <Button size="compact" onClick={() => void skip()} disabled={off}>
              {playCopy('skip')}
            </Button>
            <Button
              size="compact"
              variant="primary"
              onClick={() => void apply()}
              disabled={off || noneTicked}
            >
              {playCopy('applyMarkDone')}
            </Button>
          </>
        ) : seatFree ? (
          <span className="su-play-act__state">{playCopy('nothingForYourSeat')}</span>
        ) : nothingToTally ? null : inGame ? (
          <Button size="compact" onClick={() => void skip()} disabled={off}>
            {playCopy('markDone')}
          </Button>
        ) : null}
        {!downtime.locked && (
          <DowntimeStepNav
            step={stepIndex}
            count={stepCount}
            off={off}
            onEnd={end}
            onAdvance={forwardApplies ? () => void applyAndGoOn() : downtime.advance}
            {...(forward === undefined ? {} : { forward })}
          />
        )}
      </div>
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={open => {
          if (!open) setEnding(null)
        }}
        title={playCopy('endDowntime2')}
        body={
          <>
            {(ending ?? []).length > 0 && (
              <span>
                {playCopy('endDowntimeSkipped', { steps: stepNames(steps, ending ?? []) })}
              </span>
            )}
            {bayOwed && (
              <span>{playDowntimeCopy('bayStillOwed', { upkeepStepName: UPKEEP_STEP_NAME })}</span>
            )}
          </>
        }
        confirmLabel={playCopy('endAnyway')}
        cancelLabel={playCopy('goBack')}
        onConfirm={() => {
          setEnding(null)
          play.endDowntime()
        }}
      />
    </TitledBox>
  )
}
