/** What a Campaign asks after a session, and where somebody on their own goes from here. */

import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import type { SessionAfter } from 'kithtown/kith/ui/react/after-session'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { closeRooms, openRooms, serveReads } from '../../../replica/__tests__/fakeRooms'

const gone: unknown[] = []
const serverMocks = await installServerMocks({
  call: name => (name === 'invites.link' ? 'abcd-1234' : undefined),
  also: {
    '@tanstack/react-router': () => ({
      useRouter: () => ({ navigate: async (to: unknown) => void gone.push(to) })
    })
  }
})
const { GameOverview } = await import('../GameOverview')
const { PilotNextStep } = await import('../../../build/sheet/PilotNextStep')
const { SyncContext } = await import('../../../replica/syncContext')
const { SheetTabContext } = await import('../../../build/sheet/sheetTab.model')

const LIVE = { status: 'live', canWrite: true, outdated: false } as const
const AFTER: SessionAfter = {
  sessionId: 's1',
  startsAt: Date.UTC(2027, 0, 1, 19) / 1000,
  recap: null,
  url: 'https://kith.town/campaigns/c/sessions#past-s1',
  writeUrl: 'https://kith.town/campaigns/c/sessions/s1',
  dateUrl: 'https://kith.town/campaigns/c/sessions#add-session',
  next: null
}
const member = (userId: string, mediator = false) => ({
  userId,
  displayName: userId,
  mediator,
  joinedAt: 1
})

async function overview(
  after: SessionAfter | null,
  members = [member('u1', true), member('u2')],
  waiting: object[] = [],
  sessionDays: string[] = []
) {
  const reads = {
    'account.me': { _id: 'u1', displayName: 'Ash' },
    'games.members': members,
    'games.listing': { pilots: [], mechs: [], crawlers: [], softLinks: [] },
    'games.waiting': waiting,
    'plan.get': null
  }
  setQueryAnswers(reads)
  serveReads('g1', reads)
  const game = {
    _id: 'g1',
    name: 'Tenacity',
    mediator: true,
    tableRunner: true,
    sessionDays
  } as never
  await act(async () => {
    render(
      <SyncContext.Provider value={LIVE}>
        <GameOverview
          game={game}
          kithDay={undefined}
          after={after}
          asksHearing={false}
          follows={undefined}
        />
      </SyncContext.Provider>
    )
  })
}

const inside = (tag: string) => document.querySelector(tag)?.shadowRoot
const words = (tag: string) => inside(tag)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
const press = (tag: string, name: string) =>
  act(async () =>
    [...(inside(tag)?.querySelectorAll<HTMLElement>('st-button') ?? [])]
      .find(button => button.textContent?.trim() === name)
      ?.click()
  )

beforeEach(() => {
  localStorage.clear()
  gone.length = 0
  openRooms('g1')
})
afterEach(() => {
  cleanup()
  closeRooms()
})
afterAll(() => serverMocks.restore())

describe('a Campaign’s Overview', () => {
  test('asks its Mediator for the recap and the next date', async () => {
    await overview(AFTER)
    await waitFor(() => expect(words('st-after-session')).toContain('Write the recap'))
    expect(words('st-after-session')).toContain('Pick the next date')
  })

  test('leaves the next date of a player’s line to the one above it', async () => {
    const next = AFTER.startsAt + 7 * 86_400
    const line = { ...AFTER, writeUrl: null, dateUrl: null, recap: { body: 'We won.' }, next }
    await overview(line, undefined, [], ['2999-01-01'])
    await waitFor(() => expect(words('st-after-session')).toContain('Read the recap'))
    expect(words('st-after-session')).not.toContain('Next session')
    cleanup()
    await overview(line)
    await waitFor(() => expect(words('st-after-session')).toContain('Next session'))
  })

  test('says nothing of a session with nobody else’s', async () => {
    await overview(null)
    expect(document.querySelector('st-after-session, st-next-step')).toBeNull()
  })

  test('with one person in it leads with the invite link', async () => {
    await overview(null, [member('u1', true)])
    await waitFor(() => expect(words('st-next-step')).toContain('Invite your players'))
    expect(inside('st-next-step')?.querySelector('input')?.value).toEndWith(
      '/campaigns/invite/abcd-1234'
    )
    expect(screen.queryByText('Nobody has joined yet.')).toBeNull()
  })

  test('asks for no players where some joined on Kith.town', async () => {
    await overview(null, [member('u1', true)], [{ person: 'p2', name: 'Rae' }])
    expect(document.querySelector('st-next-step')).toBeNull()
    expect(screen.getByText(/Rae/)).toBeTruthy()
  })
})

describe('a finished pilot', () => {
  async function sheet(games: object[], tab: 'sheet' | 'log' = 'sheet') {
    setQueryAnswers({ 'games.listMine': games })
    await act(async () => {
      render(
        <SyncContext.Provider value={LIVE}>
          <SheetTabContext.Provider value={tab}>
            <PilotNextStep />
          </SheetTabContext.Provider>
        </SyncContext.Provider>
      )
    })
  }

  test('of somebody in no Campaign opens an invite link here, until they play solo', async () => {
    await sheet([])
    await waitFor(() => expect(words('st-next-step')).toContain('Start a campaign'))
    await press('st-next-step', 'Open an invite link')
    const field = inside('st-next-step')?.querySelector('input')
    if (!field) throw new Error('no field')
    field.value = 'https://salvageunion.io/campaigns/invite/abcd-1234'
    await press('st-next-step', 'Open')
    expect(gone).toMatchObject([{ to: '/campaigns/invite/abcd-1234' }])
    await press('st-next-step', 'Cancel')
    await press('st-next-step', 'I play solo')
    expect(words('st-next-step')).toBe('')
  })

  test('asks nobody who is in a Campaign, and only on the sheet’s first page', async () => {
    await sheet([{ _id: 'g1' }])
    expect(document.querySelector('st-next-step')).toBeNull()
    cleanup()
    await sheet([], 'log')
    expect(document.querySelector('st-next-step')).toBeNull()
  })
})
