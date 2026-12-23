/**
 * A stand-in `Play` for the Actions column's tests: the seat's `resolving`,
 * its mount and the Downtime step held in component state, as the optimistic
 * updates hold them, and every write recorded by name. The column is
 * rendered with an injected store and dice, as `useActionsDeck`'s tests do.
 */

import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { SeatResolving } from 'game-domain/schemas/seat'
import type { ComponentProps } from 'react'
import { useState } from 'react'
import type { rollForTable } from '../../components/index'
import type { BoardOption } from '../boardMenu.model'
import { PlayActionsColumn } from '../PlayActionsColumn'
import type { PlayStore } from '../play.model'
import type { ClaimAnswer, Play, Situation } from '../situation.model'
import type { SceneState } from '../useScene'
import { CLEAR_SCENE } from '../useScene'
import { DEFAULT_SEAT } from '../useSeat'

/** One write the column sent, by name. */
export type Write = { name: string; args?: unknown }

type Member = { userId: string; displayName: string }

type HarnessProps = {
  pilot: Pilot
  mech?: Mech | null
  situation: Situation
  store: PlayStore
  rollFor?: typeof rollForTable
  gameId?: string | null
  mediator?: boolean
  initialResolving?: SeatResolving | null
  /** The seat's boarded mech, when it is not `mech` (one the store cannot find). */
  boardedMechId?: string
  downtime?: {
    stepIndex: number
    members?: Member[]
    done?: Member[]
    /** The steps the server already records taken for this pilot (as after a reload). */
    doneSteps?: number[]
    /** The Deterioration roll left a Bay to pick. */
    bayOwed?: boolean
  }
  /** The room's answer to the Upkeep op: true when this press paid it. */
  payUpkeep?: () => Promise<ClaimAnswer>
  canWrite?: boolean
  /** The Game's Scene conditions; clear by default. */
  scene?: SceneState
  writes: Write[]
  /** What the table shares: the seats and the crew's names (the Table's Moment). */
  table?: ComponentProps<typeof PlayActionsColumn>['table']
}

/** The viewer, as `account.me` answers in a Game. */
const ME = 'u-me'

/** Every die shows 14: a Core Mechanic Success. */
export const rollFourteen: typeof rollForTable = async () => () => 14

/** The stand-in `Play` itself, for a test that renders more than the Actions column. */
export function useHarnessPlay({
  pilot,
  mech = null,
  situation: initialSituation,
  gameId = null,
  mediator = false,
  initialResolving = null,
  boardedMechId: boardedOverride,
  downtime,
  payUpkeep = async () => 'made',
  canWrite = true,
  scene = CLEAR_SCENE,
  writes
}: Omit<HarnessProps, 'store' | 'rollFor'>): Play {
  const [resolving, setResolving] = useState<SeatResolving | null>(initialResolving)
  const [situation, setSituation] = useState<Situation>(initialSituation)
  const [stepIndex, setStepIndex] = useState(downtime?.stepIndex ?? 0)
  const [done, setDone] = useState<Member[]>(downtime?.done ?? [])
  const [doneSteps, setDoneSteps] = useState<readonly number[]>(downtime?.doneSteps ?? [])
  const record = (name: string, args?: unknown) => {
    writes.push(args === undefined ? { name } : { name, args })
  }
  const boardedMechId =
    situation !== 'boarded' ? null : (boardedOverride ?? (mech ? mech.id : null))
  const options: BoardOption[] = mech
    ? [{ mechId: mech.id, serverId: null, name: mech.name, state: 'yours', note: null }]
    : []
  const solo = gameId === null
  const members = downtime?.members ?? []

  const play: Play = {
    target: { pilotId: pilot.id, gameId, gameName: solo ? null : 'The Rust Belt Run', mediator },
    pilot,
    situation,
    boardedMech: boardedMechId === null || boardedMechId !== mech?.id ? null : mech,
    boardedMechId,
    mechs: options,
    setOnFoot: () => {
      record('setOnFoot')
      setSituation('onFoot')
    },
    board: mechId => {
      record('board', mechId)
      setSituation('boarded')
    },
    assignAndBoard: option => record('assignAndBoard', option.mechId),
    canChangeDowntime: solo || mediator,
    startDowntime: () => record('startDowntime'),
    endDowntime: () => record('endDowntime'),
    seat: {
      seat: {
        ...DEFAULT_SEAT,
        mount:
          boardedMechId === null ? { kind: 'foot' } : { kind: 'boarded', mechId: boardedMechId },
        range: 'Close',
        resolving
      },
      board: mechId => record('seat.board', mechId),
      assignAndBoard: () => record('seat.assignAndBoard'),
      dismount: () => record('seat.dismount'),
      eject: () => record('seat.eject'),
      setRange: next => record('seat.setRange', next),
      toggleEffect: ref => record('seat.toggleEffect', ref),
      setResolving: next => {
        record('seat.setResolving', next)
        setResolving(next)
      },
      clearResolving: () => {
        record('seat.clearResolving')
        setResolving(null)
      }
    },
    scene,
    downtime: {
      downtime: {
        running: situation === 'downtime',
        stepIndex: situation === 'downtime' ? stepIndex : null,
        completedBy: done,
        upkeepSpent: downtime?.bayOwed === true,
        ...(downtime?.bayOwed ? { deteriorated: true, bayOwed: true } : {}),
        members
      },
      locked: !solo && !mediator,
      begin: () => record('downtime.begin'),
      advance: () => {
        record('downtime.advance')
        setStepIndex(i => i + 1)
        setDone([])
      },
      setStep: solo
        ? i => {
            record('downtime.setStep', i)
            setStepIndex(i)
          }
        : null,
      end: () => record('downtime.end'),
      doneSteps,
      // The step's batch: what it applies to the pilot (`patch`), and the mech's share.
      markStepDone: async (i, patch, mech) => {
        record('downtime.markStepDone', { stepIndex: i, patch, ...(mech ? { mech } : {}) })
        if (doneSteps.includes(i)) return false
        setDoneSteps(d => [...d, i])
        // In a Game the room reads the member done off the step op they took.
        if (!solo) {
          const self = members.find(m => m.userId === ME) ?? { userId: ME, displayName: 'Me' }
          setDone(d => [...d, self])
        }
        return true
      },
      // Solo, Restore's healing run again (r5 A12): once per step.
      healAgain: solo
        ? async (i, patch) => {
            record('downtime.healAgain', { stepIndex: i, patch })
            return true
          }
        : null,
      // The Upkeep or Nanites op on the crawler (`downtime.claim`).
      claim: async (claim, crawlerId, patch) => {
        record('downtime.claim', { claim, crawlerId, patch })
        return claim === 'upkeep' ? payUpkeep() : 'made'
      },
      // Tally Salvage's move into the crawler (`downtime.moveScrap`, r6 D1); it takes the step.
      moveScrap: async move => {
        record('downtime.moveScrap', move)
        setDoneSteps(d => (d.includes(stepIndex) ? d : [...d, stepIndex]))
        return true
      }
    },
    canWrite,
    readOnly: canWrite ? null : { stamp: 'Read-only', says: 'Read-only.' }
  }
  return play
}

export function Harness({ store, rollFor = rollFourteen, table, ...props }: HarnessProps) {
  const play = useHarnessPlay(props)
  return (
    <PlayActionsColumn
      target={play.target}
      play={play}
      store={store}
      rollFor={rollFor}
      table={table}
    />
  )
}
