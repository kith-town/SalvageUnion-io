/** The Rolls list on a Campaign's Overview (play.md §3), over a fake room. */

import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { RollRow } from 'kithtown/ui/react/roll-list'
import { installServerMocks } from '../../../components/__tests__/serverMock'
import {
  acts,
  answerActs,
  closeRooms,
  openRooms,
  serve
} from '../../../replica/__tests__/fakeRooms'
import type { RollLine } from '../../../rooms/game/rolls'

const serverMocks = await installServerMocks()
const { GameRolls } = await import('../GameRolls')
const { withNewest } = await import('../useGameRolls')
const { SyncContext } = await import('../../../replica/syncContext')

const line = (n: number, over: Partial<RollLine> = {}): RollLine => ({
  id: `r${n}`,
  at: n,
  who: 'Mira',
  what: 'Reload',
  dice: '17',
  outcome: 'It works',
  ...over
})
const event = (n: number) => ({ _id: `r${n}`, ts: n, kind: 'roll', text: '', actorId: 'u1' })

const list = () =>
  document.querySelector('st-roll-list') as HTMLElement & { rolls: RollRow[]; more: boolean }
const show = () =>
  act(async () => {
    render(
      <SyncContext.Provider value={{ status: 'live', canWrite: true } as never}>
        <GameRolls gameId="g1" />
      </SyncContext.Provider>
    )
  })

beforeEach(() => openRooms('g1'))
afterEach(() => {
  cleanup()
  closeRooms()
})
afterAll(() => serverMocks.restore())

test('with no rolls, it says so', async () => {
  serve('g1', { events: [] })
  await show()
  await screen.findByText('No rolls yet.')
})

test('each roll says what it came to over its dice, a new one joins, and older ones are read on asking', async () => {
  serve('g1', { events: [event(5)] })
  let newest = [line(5, { private: true }), line(4, { outcome: '' })]
  answerActs(({ name, args }) => {
    if (name !== 'changeLog.rolls') return undefined
    return args.after ? { rolls: [line(3)], more: false } : { rolls: newest, more: true }
  })
  await show()
  await waitFor(() => expect(list().rolls).toHaveLength(2))
  expect(list().rolls).toMatchObject([
    { result: 'It works', detail: 'rolled 17, private' },
    { result: '17' }
  ])
  expect(list().more).toBe(true)
  await act(async () => void list().dispatchEvent(new CustomEvent('st-more')))
  await waitFor(() => expect(list().rolls).toHaveLength(3))
  expect(acts.at(-1)?.args).toEqual({ after: { at: 4, id: 'r4' } })
  expect(list().more).toBe(false)

  newest = [line(6), ...newest]
  serve('g1', { events: [event(5), event(6)] })
  await waitFor(() => expect(list().rolls.map(roll => roll.id)).toEqual(['r6', 'r5', 'r4', 'r3']))
  expect(list().more).toBe(false)
})

test('a page that meets none of what is held stands alone: the rolls between were missed', () => {
  const held = { rolls: [line(2), line(1)], more: false }
  const page = { rolls: [line(9), line(8)], more: true }
  expect(withNewest(held, page)).toBe(page)
})

test('a roll that lands late, made before the newest one, joins too', async () => {
  serve('g1', { events: [event(5)] })
  let page = [line(5)]
  answerActs(({ name }) => (name === 'changeLog.rolls' ? { rolls: page, more: false } : undefined))
  await show()
  await waitFor(() => expect(list().rolls).toHaveLength(1))
  page = [line(5), line(4)]
  serve('g1', { events: [event(5), event(4)] })
  await waitFor(() => expect(list().rolls).toHaveLength(2))
})
