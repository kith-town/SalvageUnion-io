/**
 * The reactor's writes in Play, shared by the Reactor row (`PlayReactorRow`)
 * and the action resolve's Push (`useActionsDeck`), so a Push, its harm to a
 * Bio-Chassis's pilot and a confirmed Meltdown are written one way.
 *
 * Each write goes through `runWrite`, and what follows a Push (the pilot's
 * harm, the readout, a Meltdown prompt) waits for the mech's write to land:
 * a refused Push says so once and shows nothing it did not do.
 */

import { hasCondition, withCondition } from 'game-domain/mechConditions'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { HeatCheckEffect, Roll } from 'salvageunion-reference/rules'
import { mechPush, pilotOverloadPatch } from '../lib/rules/actionPatches'
import { runWrite } from '../lib/runWrite'
import { pilotTurn, writeInTurn } from '../lib/writeInTurn'
import { playCopy } from '../messages/play'
import type { ChangeMeta } from '../replica/provenance'
import { PLAY_TXN } from '../replica/provenance'
import { noteLoss, overloadLoss } from './partLoss.model'
import type { PlayStore } from './play.model'
import { recordPlayChange } from './playRolls.model'

type Store = Pick<PlayStore, 'get' | 'update'>

/** The crawler the pilot crews: its Tech Level sets their max HP (Stat Training). */
type Crew = { pilot: Pilot | null; crawler: Pick<Crawler, 'techLevel'> | null }

/** What a Push came to (`mechPush`). */
export type Pushed = NonNullable<ReturnType<typeof mechPush>>

/** A Bio-Chassis overload's harm to the pilot aboard, written to the pilot. */
export function hurtPilot(
  store: Store,
  { pilot, crawler }: Crew,
  effect: HeatCheckEffect,
  meta: ChangeMeta = PLAY_TXN
): void {
  if (pilot === null) return
  // In turn with the injuries the sheet and the Injury roll write.
  runWrite(() =>
    writeInTurn(pilotTurn(pilot.id), async () => {
      const patch = pilotOverloadPatch(store.get('pilot', pilot.id) ?? pilot, crawler, effect)
      if (patch !== null) await store.update('pilot', pilot.id, patch, meta)
    })
  )
}

/**
 * Push `mech` as the store holds it now (Core Book p.234): write it, then,
 * once that lands, the pilot's harm and `onApplied`. Returns what it came to
 * at once (a roll log's outcome reads it in the same tick), or null where the
 * Push would pass the Heat Cap and nothing is written. `as` is a surface other
 * than Play (the sheet's Roll): its own name in the Change Log, and nothing on
 * Play's Feed or strip, nor a lost part for Play to ask about. `pilotIsTheirs` false leaves the pilot's harm unwritten.
 */
export function pushMech(
  {
    store,
    mech,
    pilot,
    crawler,
    roll,
    heatScale,
    as,
    pilotIsTheirs = true
  }: Crew & {
    store: Store
    mech: Mech
    roll: Roll
    heatScale: number
    as?: ChangeMeta
    pilotIsTheirs?: boolean
  },
  onApplied: (pushed: Pushed) => void,
  onRefused?: () => void
): Pushed | null {
  const pushed = mechPush(store.get('mech', mech.id) ?? mech, pilot?.abilities, roll, heatScale)
  if (pushed === null) return null
  runWrite(
    () => store.update('mech', mech.id, pushed.patch, as ?? PLAY_TXN),
    () => {
      if (pilotIsTheirs) hurtPilot(store, { pilot, crawler }, pushed.effect, as)
      if (!as) {
        if (pushed.effect.shutdown) noteShutdown(mech.name)
        noteLoss(mech.id, overloadLoss(pushed.effect))
      }
      onApplied(pushed)
    },
    onRefused
  )
  return pushed
}

/** A mech's power, as its unit card and the phone's vitals say it (r7 B2). */
export type ReactorState = 'shutdown' | 'vulnerable'

/** The chips a mech's conditions put on its card: Shut down, then Vulnerable. */
export function reactorStates(conditions: readonly string[]): ReactorState[] {
  return [
    ...(hasCondition(conditions, 'Shutdown') ? (['shutdown'] as const) : []),
    ...(hasCondition(conditions, 'Vulnerable') ? (['vulnerable'] as const) : [])
  ]
}

/** A mech's conditions no other mark on its card says: all but its power's and Destroyed, its stamp. */
export function otherConditions(conditions: readonly string[]): string[] {
  return conditions.filter(
    c => !['Shutdown', 'Vulnerable', 'Destroyed'].some(said => hasCondition([c], said))
  )
}

/** Each state's chip. */
export const REACTOR_STATE_TEXT: Record<ReactorState, string> = {
  shutdown: playCopy('shutDown'),
  vulnerable: playCopy('vulnerable')
}

/** The Feed's line, when a Heat Check shut the mech down: its time is when (r7 B2). */
export function noteShutdown(mechName: string): void {
  recordPlayChange(`${playCopy('shutDown')} · ${mechName}`)
}

/**
 * Power the mech back on (Core Book p.235: it re-activates at the end of the
 * next turn): Shutdown and the Vulnerable it brought go, and the Feed says so.
 */
export function powerBackOn(store: Store, mech: Pick<Mech, 'id' | 'name' | 'conditions'>): void {
  runWrite(
    () => {
      const conditions = store.get('mech', mech.id)?.conditions ?? mech.conditions
      const off = withCondition(withCondition(conditions, 'Shutdown', false), 'Vulnerable', false)
      return store.update('mech', mech.id, { conditions: off }, PLAY_TXN)
    },
    () => recordPlayChange(`${playCopy('powerBackOn')} · ${mech.name}`)
  )
}

/** The player's half of a Meltdown: mark the mech Destroyed (ADR-007). */
export function confirmMeltdown(
  store: Store,
  mechId: string,
  onApplied: () => void,
  meta: ChangeMeta = PLAY_TXN,
  onRefused?: () => void
): void {
  runWrite(
    () => {
      const conditions = store.get('mech', mechId)?.conditions ?? []
      return store.update(
        'mech',
        mechId,
        { conditions: withCondition(conditions, 'Destroyed', true) },
        meta
      )
    },
    onApplied,
    onRefused
  )
}
