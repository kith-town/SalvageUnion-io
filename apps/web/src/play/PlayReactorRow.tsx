/**
 * PlayReactorRow — the mech's Reactor as a row of the Actions list (play.md
 * §5): the Heat Check on the Reactor Overload table, Push, Vent and Shut
 * down, writing the reactor's patches (`lib/rules/actionPatches`).
 *
 * The roll is the table's (`PlayRollInstrument`, R8): its stamp is the one
 * roll control, "Heat Check:", or "Push:" while Push is pressed (+2 Heat,
 * then the Heat Check, Core Book p.234; the Scene's conditions scale it:
 * `heatScale`); an overload is its marked row and
 * what it came to the line under it. Push is never a second roll button.
 *
 * ADR-007: Push, Heat Check, Vent and Shut down are bookkeeping and apply on
 * one press; a Meltdown's destruction is the player's, behind its own button.
 * A Push that would pass the Heat Capacity is refused and says why (Core Book
 * p.234). Every Heat Check's dice go on Play's roll log with what they came to
 * (`rollFor`, `playRolls.model.ts`: the Feed, the Game's log, Discord); a Vent
 * or a Shut down is an applied change on the Feed (`recordPlayChange`).
 *
 * A Mini one a line in the list (ruleset §1.3; `playLineModel`, the Reactor
 * being no reference entity), its controls in its chip group (C8); the table
 * and the result are its contentful body, plain content (N3, play.md §12).
 * Not on hand, it is its head alone, the need its chip.
 */

import { mechHasCondition, mechMaxima } from 'game-domain/rules/crewStatus'
import { pushHeatAt } from 'game-domain/rules/sceneConditions'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { useEffect, useRef, useState } from 'react'
import {
  canPush,
  overloadTableName,
  overloadTableOf,
  resolveChassisRef,
  resolveGauge,
  resolvePoolStart
} from 'salvageunion-reference/rules'
import { Button, Entity, Toggle, toast } from '../components/index'
import {
  describeHeatCheck,
  heatCheckOncePatch,
  shutdownTogglePatch,
  ventPatch
} from '../lib/rules/actionPatches'
import { runWrite } from '../lib/runWrite'
import { useStanding } from '../lib/useStanding'
import { playCopy } from '../messages/play'
import { PLAY_TXN } from '../replica/provenance'
import { NeedChip } from './PlayActionRow'
import { PlayRollInstrument } from './PlayRollInstrument'
import { noteLoss, overloadLoss } from './partLoss.model'
import type { PlayStore } from './play.model'
import { playLineModel } from './playLine.model'
import { recordPlayChange } from './playRolls.model'
import {
  confirmMeltdown,
  hurtPilot,
  noteShutdown,
  powerBackOn,
  pushMech
} from './reactorWrites.model'
import type { PlayActions } from './usePlayActions'

/** What the last roll or act came to; `overloadRoll` marks the table. */
type ReactorLog = { text: string; meltdown: boolean; overloadRoll?: number }

const MODEL = playLineModel({ name: 'Reactor', key: 'reactor' })

type PlayReactorRowProps = {
  mech: Mech
  /** The pilot aboard, whom a Bio-Chassis's overload can hurt (WWHF p.79). */
  pilot: Pilot | null
  /** The pilot's crawler: its Tech Level sets their max HP (Stat Training). */
  crawler: Crawler | null
  store: PlayStore
  rollFor: PlayActions['rollFor']
  /** Why it is not on hand ("needs Boarded"), or null when it is. */
  need: string | null
  canWrite: boolean
  /** What the Scene's conditions multiply Heat gained by (`sceneHeatScale`); 1 by default. */
  heatScale?: number
}

export function PlayReactorRow({
  mech,
  pilot,
  crawler,
  store,
  rollFor,
  need,
  canWrite,
  heatScale = 1
}: PlayReactorRowProps) {
  const [log, setLog] = useState<ReactorLog | null>(null)
  // Push pressed: the stamp's next roll is a Push.
  const [pushing, setPushing] = useState(false)
  const fresh = () => store.get('mech', mech.id) ?? mech
  const chassis = resolveChassisRef(mech.chassisRef)
  // A Bio-Chassis overloads on its own table (We Were Here First p.79).
  const overloadTable = overloadTableOf(chassis)
  const overloadTableTitle = overloadTableName(overloadTable)
  const now = fresh()
  const shutDown = mechHasCondition(now, 'Shutdown')
  const cap = mechMaxima(now, pilot?.abilities, []).maxHeat
  const heat = resolveGauge(now.currentHeat, cap)
  const pushHeat = pushHeatAt(heatScale)
  const pushLocked = !canPush(heat, cap, pushHeat)
  const away = need !== null
  const off = !canWrite || away
  // At its Heat Capacity the rules call for a Heat Check (Core Book p.234):
  // the row says so over its roll (r6 A6), as the Actions' head does.
  const due = !away && cap > 0 && heat >= cap
  // What the roll came to stays on screen, a phone's Act tab too (r6 A6).
  const noteRef = useRef<HTMLParagraphElement>(null)
  const logText = log?.text
  useEffect(() => {
    if (logText !== undefined) noteRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [logText])

  const standing = useStanding({ off })

  async function doPush() {
    setPushing(false)
    // What the Push came to, read by the roll log once the dice are.
    let said: string | undefined
    const roll = await rollFor(overloadTableTitle, 'Push', {
      plainD20s: 1,
      outcome: () => said
    })
    // Gone, or off from another screen, while they were in the air: not pushed.
    if (standing.current?.off !== false) return
    const pushed = pushMech(
      { store, mech, pilot, crawler, roll, heatScale },
      ({ text, meltdown, overloadRoll }) =>
        setLog({ text, meltdown, ...(overloadRoll === undefined ? {} : { overloadRoll }) })
    )
    said = pushed?.text
  }

  async function doHeatCheck() {
    let said: string | undefined
    const roll = await rollFor(overloadTableTitle, playCopy('heatCheck'), {
      plainD20s: 1,
      outcome: () => said
    })
    // Said, since the strip's press takes the check as made.
    if (standing.current?.off !== false) return void toast(playCopy('rollFailed'))
    const m = fresh()
    const { maxHeat, maxSP } = mechMaxima(m, pilot?.abilities, [])
    const { patch, effect, meltdown } = heatCheckOncePatch({
      heat: resolveGauge(m.currentHeat, maxHeat),
      currentSP: resolvePoolStart(m.currentSP, maxSP),
      conditions: m.conditions,
      roll,
      table: overloadTable
    })
    const text = describeHeatCheck(effect, overloadTable)
    const { overloadRoll } = effect.result
    said = text
    runWrite(
      () => store.update('mech', mech.id, patch, PLAY_TXN),
      () => {
        setLog({ text, meltdown, ...(overloadRoll === undefined ? {} : { overloadRoll }) })
        hurtPilot(store, { pilot, crawler }, effect)
        if (effect.shutdown) noteShutdown(mech.name)
        noteLoss(mech.id, overloadLoss(effect))
      }
    )
  }

  function doVent() {
    const before = resolveGauge(fresh().currentHeat, cap)
    runWrite(
      () => store.update('mech', mech.id, ventPatch(fresh().conditions), PLAY_TXN),
      () => {
        setLog({
          text: playCopy('ventedHeat0VulnerableShut'),
          meltdown: false
        })
        recordPlayChange(`Vent · Heat ${before}→0, Vulnerable`)
      }
    )
  }

  function doShutdown() {
    const shutting = !mechHasCondition(fresh(), 'Shutdown')
    // Back on is the unit card's Power back on, one way (r7 B2).
    if (!shutting) return powerBackOn(store, fresh())
    runWrite(
      () => store.update('mech', mech.id, shutdownTogglePatch(fresh().conditions), PLAY_TXN),
      () => noteShutdown(mech.name)
    )
  }

  function meltDown() {
    confirmMeltdown(store, mech.id, () => setLog(null))
  }

  function togglePush() {
    if (!pushing && pushLocked) {
      setLog({
        text: playCopy('noPushAtHeat2', { heat, cap, gain: pushHeat }),
        meltdown: false
      })
      return
    }
    setPushing(!pushing)
  }

  const controls = away ? undefined : (
    <>
      <Toggle
        size="mini"
        onClick={togglePush}
        disabled={off}
        pressed={pushing}
        title={
          pushLocked
            ? playCopy('noPushAtHeat', { heat, cap })
            : playCopy('pushHeatThenTheHeatCheck', { gain: pushHeat })
        }
      >
        {playCopy('push')}
      </Toggle>
      <Button size="mini" onClick={doVent} disabled={off}>
        {playCopy('vent')}
      </Button>
      <Toggle size="mini" onClick={doShutdown} disabled={off} pressed={shutDown}>
        {shutDown ? playCopy('powerBackOn') : playCopy('shutDown')}
      </Toggle>
    </>
  )

  return (
    <li
      className="su-play-act"
      data-away={away || undefined}
      data-action-key="reactor"
      data-heat-due={due || undefined}
    >
      <Entity
        size="mini"
        context="play"
        model={MODEL}
        // The mech's own: an action wears its source unit's tone.
        tint="mech"
        dim={away}
        {...(away ? { state: <NeedChip need={need} /> } : { controls })}
        {...(away
          ? {}
          : {
              body: {
                text: false,
                children: (
                  <div className="su-play-resolve">
                    {due && (
                      <p className="su-play-resolve__note" role="status">
                        {playCopy('heatCheckDue', { heat, cap })}
                      </p>
                    )}
                    <PlayRollInstrument
                      table={overloadTableTitle}
                      roll={log?.overloadRoll ?? null}
                      stamp={playCopy(pushing ? 'pushStamp' : 'heatCheckStamp')}
                      pressAs={pushing ? 'push' : 'heat'}
                      onRoll={off ? undefined : () => void (pushing ? doPush() : doHeatCheck())}
                    />
                    {log ? (
                      <p ref={noteRef} className="su-play-resolve__note" aria-live="polite">
                        {log.text}
                      </p>
                    ) : null}
                    {log?.meltdown && (
                      <Button variant="primary" size="compact" onClick={meltDown}>
                        {playCopy('confirmMeltdownMarkMechDestroyed')}
                      </Button>
                    )}
                  </div>
                )
              }
            })}
      />
    </li>
  )
}
