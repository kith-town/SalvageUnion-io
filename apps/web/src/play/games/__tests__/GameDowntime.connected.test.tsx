/**
 * The Downtime checklist's screens (docs/architecture/play.md §9): the
 * Campaign's Party tab shows the crew's steps and what each Pilot has left,
 * and a Pilot's own steps are on their sheet, for their player and the
 * Mediator alone.
 */

import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DowntimeRun } from 'game-domain/rules/downtimeList'
import { CREW_STEPS, PILOT_STEPS } from 'game-domain/rules/downtimeList'
import type { ReactElement } from 'react'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import {
  acts,
  answerActs,
  closeRooms,
  openRooms,
  serveReads
} from '../../../replica/__tests__/fakeRooms'

const serverMocks = await installServerMocks()
const { GameDowntime, StartDowntime } = await import('../GameDowntime')
const { PilotDowntime } = await import('../../../build/sheet/PilotDowntime')
const { SheetTabContext } = await import('../../../build/sheet/sheetTab.model')
const { SyncContext } = await import('../../../replica/syncContext')

const [crewStep] = CREW_STEPS
const [pilotStep] = PILOT_STEPS
if (crewStep === undefined || pilotStep === undefined) throw new Error('no steps')

const RUN: DowntimeRun = { startedAt: 1, crew: [], pilots: { p2: PILOT_STEPS.map(s => s.id) } }

const pilot = (id: string, ownerId: string | null, callsign: string) => ({
  _id: id,
  appId: id,
  ownerId,
  body: { id, name: callsign, callsign }
})

function answer(run: DowntimeRun | null, me = 'u1') {
  const all = {
    'account.me': { _id: me, displayName: 'Ash' },
    'games.members': [
      { userId: 'u1', displayName: 'Ash', mediator: false, joinedAt: 1 },
      { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 },
      { userId: 'gm', displayName: 'Mara', mediator: true, joinedAt: 3 }
    ],
    'games.listing': {
      pilots: [
        pilot('p1', 'u1', 'Bonesaw'),
        pilot('p2', 'u2', 'Wrench'),
        pilot('p3', null, 'Spare')
      ],
      mechs: [],
      crawlers: [],
      softLinks: []
    },
    'downtime.run': run
  }
  setQueryAnswers(all)
  serveReads('g1', all)
}

const live = (ui: ReactElement) =>
  render(
    <SyncContext.Provider value={{ status: 'live', canWrite: true } as never}>
      {ui}
    </SyncContext.Provider>
  )
const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })

beforeEach(() => openRooms('g1'))
afterEach(() => {
  cleanup()
  closeRooms()
})
afterAll(() => serverMocks.restore())

describe('on the Campaign’s Party tab', () => {
  test('the crew ticks its steps, and each assigned Pilot shows what is left', async () => {
    answer(RUN)
    live(<GameDowntime gameId="g1" mediator={false} />)
    expect(screen.getByRole('link', { name: /Bonesaw/ }).getAttribute('href')).toContain('p1')
    expect(screen.getByText('0/6')).toBeTruthy()
    expect(screen.getByText('6/6')).toBeTruthy()
    expect(screen.queryByText('Spare')).toBeNull()
    expect(screen.queryByRole('button', { name: 'End Downtime' })).toBeNull()
    fireEvent.click(box(crewStep.name))
    await waitFor(() =>
      expect(acts).toEqual([
        { gameId: 'g1', name: 'downtime.tick', args: { step: crewStep.id, done: true } }
      ])
    )
  })

  test('the Mediator ends it once asked', async () => {
    answer(RUN, 'gm')
    live(<GameDowntime gameId="g1" mediator />)
    fireEvent.click(screen.getByRole('button', { name: 'End Downtime' }))
    expect(acts).toEqual([])
    const buttons = await screen.findAllByRole('button', { name: 'End Downtime' })
    fireEvent.click(buttons.at(-1) as HTMLElement)
    await waitFor(() => expect(acts.map(a => a.name)).toEqual(['downtime.end']))
  })

  test('with none running there is only the button that starts one', async () => {
    answer(null, 'gm')
    live(
      <>
        <GameDowntime gameId="g1" mediator />
        <StartDowntime gameId="g1" />
      </>
    )
    expect(screen.queryByRole('region', { name: 'Downtime' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Start Downtime' }))
    await waitFor(() => expect(acts.map(a => a.name)).toEqual(['downtime.start']))
  })
})

describe('on a Pilot’s sheet', () => {
  const sheet = <PilotDowntime pilot={{ id: 'p1' }} gameId="g1" />

  test('its player ticks a step; refused, it goes back', async () => {
    answer(RUN)
    live(sheet)
    answerActs(() => {
      throw new Error('Downtime is over')
    })
    fireEvent.click(box(pilotStep.name))
    expect(box(pilotStep.name).checked).toBe(true)
    await waitFor(() => expect(box(pilotStep.name).checked).toBe(false))
    expect(acts[0]?.args).toEqual({ pilotId: 'p1', step: pilotStep.id, done: true })
  })

  test('pressed again before the first answer, the last press is what is saved', async () => {
    answer(RUN)
    live(sheet)
    fireEvent.click(box(pilotStep.name))
    fireEvent.click(box(pilotStep.name))
    await waitFor(() => expect(acts.map(a => a.args.done)).toEqual([true, false]))
  })

  test('it is on the Sheet page alone', () => {
    answer(RUN)
    live(<SheetTabContext.Provider value="story">{sheet}</SheetTabContext.Provider>)
    expect(screen.queryByRole('region')).toBeNull()
  })

  test('the Mediator has it, and the rest of the crew do not', async () => {
    answer(RUN, 'gm')
    live(sheet)
    expect(box(pilotStep.name)).toBeTruthy()
    await act(async () => answer(RUN, 'u2'))
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  test('nothing while no Downtime runs', () => {
    answer(null)
    live(sheet)
    expect(screen.queryByRole('region')).toBeNull()
  })
})
