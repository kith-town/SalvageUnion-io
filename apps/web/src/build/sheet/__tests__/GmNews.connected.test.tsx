/** What a Mediator changed while its player was away, over the player's own sheet (games.md §4). */

import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { useContext } from 'react'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { answerActs, closeRooms, openRooms, serve } from '../../../replica/__tests__/fakeRooms'
import { asGmEdit } from '../../../rooms/ops'

const serverMocks = await installServerMocks()
const { GmNews } = await import('../GmNews')
const { SheetBannerContext } = await import('../readOnlyBanner.model')

const Banner = () => <>{useContext(SheetBannerContext)}</>

let rows: object[] = []
const edit = (op: string, field: string, ts: number, source = asGmEdit('live-sheet')) => ({
  _id: `${op}:${field}`,
  kind: 'update',
  entityType: 'pilot',
  entityId: 'p1',
  field,
  before: 5,
  after: 3,
  source,
  state: 'applied',
  ts
})
const line = () =>
  document.querySelector('st-gm-edits') as (HTMLElement & { changes: string[] }) | null
const press = (event: string) =>
  act(async () => void line()?.dispatchEvent(new CustomEvent(event, { bubbles: true })))

let opened = 0
const open = () =>
  act(async () => {
    render(
      <GmNews unitId="p1" gameId="g1" onSeeLog={() => opened++}>
        <Banner />
      </GmNews>
    )
  })

beforeEach(() => {
  localStorage.clear()
  opened = 0
  rows = []
  setQueryAnswers({ 'account.me': { _id: 'u1', displayName: 'Ash' } })
  openRooms('g1')
  answerActs(({ name }) => (name === 'changeLog.forEntity' ? rows : undefined))
})
afterEach(() => {
  cleanup()
  closeRooms()
})
afterAll(() => serverMocks.restore())

describe('a sheet its Mediator edited', () => {
  test('says what changed, each once, until OK, and then only what is newer', async () => {
    const now = Date.now()
    rows = [
      edit('o3', 'genericInventory', now - 1000),
      edit('o2', 'currentHP', now - 2000),
      edit('o1', 'currentHP', now - 3000),
      edit('o0', 'currentAP', now - 4000, 'live-sheet')
    ]
    await open()
    await waitFor(() => expect(line()?.changes).toEqual(['Inventory', 'HP']))
    await press('st-seen')
    expect(line()).toBeNull()
    expect(opened).toBe(0)
    cleanup()
    rows = [edit('o4', 'currentAP', now), ...rows]
    await open()
    await waitFor(() => expect(line()?.changes).toEqual(['AP']))
    await press('st-see')
    expect(opened).toBe(1)
    expect(line()).toBeNull()
  })

  test('with nothing of theirs left in the log to say, the header counts none', async () => {
    const ts = Date.now()
    rows = [edit('o9', 'currentHP', ts, 'live-sheet')]
    await open()
    await waitFor(() => expect(localStorage.getItem('su:gm-edits-seen')).toContain(String(ts)))
    expect(line()).toBeNull()
  })

  test.each([
    ['says nothing of a vital changed while they look on: its toast did', [], null],
    [
      'says what no toast did, once one brings the log in',
      ['genericInventory'],
      ['HP', 'Inventory']
    ]
  ])('%s', async (_name, others, said) => {
    await open()
    expect(line()).toBeNull()
    const ts = Date.now()
    rows = [edit('o2', 'currentHP', ts), ...others.map(field => edit('o1', field, ts - 5000))]
    const vital = { who: 'Ash', label: 'HP', from: 5, to: 3, unitId: 'p1' }
    await act(async () =>
      serve('g1', {
        events: [{ _id: 'e1', ts, kind: 'vitals', text: '', actorId: 'gm', standIn: 'u1', vital }]
      })
    )
    if (said === null)
      await waitFor(() => expect(localStorage.getItem('su:gm-edits-seen')).toContain(String(ts)))
    await waitFor(() => expect(line()?.changes ?? null).toEqual(said))
  })
})
