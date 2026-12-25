import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'

/**
 * `TableNotices` — what a member's Games tell them on every screen of the app
 * (play.md §5): the pinned Stop Sign, proposal and role notices, and a
 * toast for every other member's act. The Games reads are answered by
 * name (`serverMock.ts`); the Game's room serves the rest (`fakeRooms.ts`).
 */

import type { QueryAnswers } from '../../components/__tests__/serverMock'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { answerActs, closeRooms, openRooms, serveReads } from '../../replica/__tests__/fakeRooms'

const mutations: { name: string; args: unknown }[] = []
const toasts: { text: string; id: unknown }[] = []

/** The Games hidden with their Kith.town campaign, as the Worker says when asked. */
let away: { gameId: string; mediator: boolean; hidden: boolean }[] = []
const serverMocks = await installServerMocks({
  call: (name, args) => {
    if (name === 'games.memberships') return away
    mutations.push({ name, args })
    return undefined
  }
})

const { TableNotices } = await import('../TableNotices')
const { SyncContext } = await import('../../replica/syncContext')
const { useUnits } = await import('../../replica/units')
const { mechFixture } = await import('../../components/__tests__/fixtures')
const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
beforeAll(hydrateStores)

beforeEach(() => {
  mutations.length = 0
  toasts.length = 0
  openRooms('g1')
  answerActs(({ name, args }) => {
    mutations.push({ name, args })
  })
})

afterEach(() => {
  closeRooms()
  document.title = ''
})

afterAll(() => {
  serverMocks.restore()
  mock.restore()
})

const GAME = { _id: 'g1', name: 'Tenacity', mediator: false, tableRunner: false }

function answers(over: QueryAnswers = {}): QueryAnswers {
  return {
    'account.me': { _id: 'u1', displayName: 'Ash' },
    'games.listMine': [GAME],
    'safety.stopSign': { stop: null, mayLift: false },
    'session.state': { live: false, startedAt: null },
    'ops.pending': [],
    'changeLog.events': [],
    'scenes.current': { conditions: [], hours: 0 },
    ...over
  }
}

function serveAll(all: QueryAnswers): void {
  setQueryAnswers(all)
  serveReads('g1', all)
}

async function renderNotices(over: QueryAnswers = {}, pathname = '/pilots/p1'): Promise<void> {
  serveAll(answers(over))
  const connected = { status: 'live' as const, canWrite: true, outdated: false }
  await act(async () => {
    render(
      <SyncContext.Provider value={connected}>
        <TableNotices pathname={pathname} />
      </SyncContext.Provider>
    )
  })
}

/** The kit's notice inside the red band, and its buttons, by their words. */
const band = () => document.querySelector('.su-stop-band st-stop-notice')
const bandText = () => band()?.shadowRoot?.textContent ?? ''
const bandButton = (label: string) =>
  [...(band()?.shadowRoot?.querySelectorAll('st-button') ?? [])].find(
    button => button.textContent?.trim() === label
  ) as HTMLElement | undefined

const notice = (kind: string) => document.querySelector(`[data-table-notice="${kind}"]`)

describe('the pinned notices', () => {
  test('with nothing to say, it takes no room', async () => {
    await renderNotices()
    expect(screen.getByRole('region', { name: 'Table notices' }).childElementCount).toBe(0)
  })

  test('the Stop Sign is a band on a sheet too, names the tab, and whoever may lift it resumes', async () => {
    document.title = 'Bonesaw · Builder'
    await renderNotices({ 'safety.stopSign': { stop: { shownAt: 1, mine: true }, mayLift: true } })
    expect(bandText()).toContain('Stop Sign: Tenacity is paused.')
    expect(document.title).toBe('Paused · Bonesaw · Builder')
    // It is not one of the strip's notices, so nothing can cover or dismiss it.
    expect(screen.getByRole('region', { name: 'Table notices' }).childElementCount).toBe(0)
    await act(async () => {
      bandButton('Resume play')?.click()
    })
    expect(mutations).toEqual([{ name: 'safety.liftStop', args: {} }])
  })

  test('a proposal waiting for the viewer says so, with the way to its Campaign, but not there', async () => {
    const asks = (id: string, ts: number) => ({
      _id: id,
      entityId: 'p1',
      entityType: 'pilot',
      targetName: 'Bonesaw',
      field: 'currentHP',
      after: 3,
      current: 7,
      reason: null,
      ts
    })
    await renderNotices({ 'ops.pending': [asks('o1', 1)] })
    expect(notice('proposal')?.textContent).toContain('Proposal · Tenacity')
    expect(notice('proposal')?.textContent).toContain('Bonesaw · HP 7 → 3')
    expect(screen.getByRole('link', { name: 'Open Campaign' }).getAttribute('href')).toBe(
      '/campaigns/g1'
    )
    cleanup()
    await renderNotices({ 'ops.pending': [asks('o1', 1), asks('o2', 2)] })
    expect(notice('proposal')?.textContent).toContain('2 proposals wait for your answer.')
    cleanup()
    // Beside a Stop Sign it still shows; it can't be dismissed, so nothing offers to.
    await renderNotices({
      'ops.pending': [asks('o1', 1)],
      'safety.stopSign': { stop: { shownAt: 1, mine: true }, mayLift: true }
    })
    expect(notice('proposal')).not.toBeNull()
    expect(band()).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Dismiss all' })).toBeNull()
    cleanup()
    await renderNotices({ 'ops.pending': [asks('o1', 1)] }, '/campaigns/g1')
    expect(notice('proposal')).toBeNull()
  })

  test('the red button floats on a Campaign’s pages and the sheets in it, and nowhere else', async () => {
    const button = () => document.querySelector('st-stop-sign')
    await renderNotices({}, '/campaigns/g1')
    expect(button()).not.toBeNull()
    await act(async () => {
      button()?.dispatchEvent(new CustomEvent('st-stop', { detail: { id: null } }))
    })
    expect(mutations).toEqual([{ name: 'safety.showStop', args: {} }])
    cleanup()

    await act(async () => {
      useUnits.setState({
        mechs: [mechFixture({ id: 'm1', gameId: 'g1' }), mechFixture({ id: 'm2', gameId: null })]
      })
    })
    await renderNotices({}, '/mechs/m1')
    expect(button()).not.toBeNull()
    cleanup()
    for (const elsewhere of ['/mechs/m2', '/pilots', '/campaigns']) {
      await renderNotices({}, elsewhere)
      expect(button()).toBeNull()
      cleanup()
    }
  })

  test('the Mediator may ask who pressed it, and nobody else is offered to', async () => {
    const up = { shownAt: 1, mine: false }
    await renderNotices({ 'safety.stopSign': { stop: { ...up, by: 'Ash' }, mayLift: true } })
    expect(bandText()).not.toContain('Ash')
    await act(async () => {
      bandButton('Show me who pressed it')?.click()
    })
    expect(bandText()).toContain('Ash pressed it. Only you can see this.')
    cleanup()
    await renderNotices({ 'safety.stopSign': { stop: up, mayLift: false } })
    expect(band()).not.toBeNull()
    expect(bandButton('Show me who pressed it')).toBeUndefined()
  })

  test('a Stop Sign that did not reach Discord says to say it aloud', async () => {
    await renderNotices({
      'safety.stopSign': { stop: { shownAt: 1, mine: true, missed: true }, mayLift: true }
    })
    expect(band()?.textContent).toContain('It didn’t post to Discord. Say it out loud.')
  })

  test('someone else’s Stop Sign offers no Resume', async () => {
    await renderNotices({
      'safety.stopSign': { stop: { shownAt: 1, mine: false }, mayLift: false }
    })
    expect(band()).not.toBeNull()
    expect(bandButton('Resume play')).toBeUndefined()
  })

  test('a hand over pins "You now mediate" for the new Mediator until dismissed (r2 B3)', async () => {
    const made = {
      _id: 'r-1',
      ts: Date.now() - 1000,
      kind: 'role',
      text: 'Ash now mediates this Campaign',
      actorId: 'org',
      about: 'u1'
    }
    await renderNotices({
      'games.listMine': [{ ...GAME, mediator: true, tableRunner: true }],
      'changeLog.events': [made]
    })
    expect(notice('role')?.textContent).toContain('You now mediate · Tenacity')
    expect(notice('role')?.textContent).toContain('You can’t see the last Mediator’s notes.')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Dismiss/ }))
    })
    expect(notice('role')).toBeNull()
  })

  test('it opens the Campaign’s page, and offers no door on that page itself', async () => {
    const made = {
      _id: 'r-2',
      ts: Date.now() - 1000,
      kind: 'role',
      text: 'Ash now mediates this Campaign',
      actorId: 'org',
      about: 'u1'
    }
    const over = {
      'games.listMine': [{ ...GAME, mediator: true, tableRunner: true }],
      'changeLog.events': [made]
    }
    await renderNotices(over)
    const door = within(notice('role') as HTMLElement).getByRole('link', { name: 'Open Campaign' })
    expect(door.getAttribute('href')).toBe('/campaigns/g1')
    cleanup()
    await renderNotices(over, '/campaigns/g1')
    expect(within(notice('role') as HTMLElement).queryByRole('link')).toBeNull()
  })

  test('a Stop Sign leaves the strip to the other notices, and Dismiss leaves it up', async () => {
    const made = {
      _id: 'r-stack',
      ts: Date.now() - 2000,
      kind: 'role',
      text: 'Ash now mediates this Campaign',
      actorId: 'org',
      about: 'u1'
    }
    await renderNotices({
      'games.listMine': [{ ...GAME, mediator: true, tableRunner: true }],
      'safety.stopSign': { stop: { shownAt: 1, mine: false }, mayLift: true },
      'changeLog.events': [made]
    })
    expect(notice('role')).not.toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Dismiss/ }))
    })
    expect(notice('role')).toBeNull()
    expect(band()).not.toBeNull()
  })

  test('one hidden with its Kith.town campaign is not said to have removed them (kith.md §9)', async () => {
    serveAll(answers())
    away = [{ gameId: 'g1', mediator: false, hidden: true }]
    const connected = { status: 'live' as const, canWrite: true, outdated: false }
    const tree = () => (
      <SyncContext.Provider value={connected}>
        <TableNotices pathname="/pilots/p1" />
      </SyncContext.Provider>
    )
    const view = render(tree())
    try {
      await act(async () => {
        serveAll(answers({ 'games.listMine': [] }))
        view.rerender(tree())
      })
      expect(notice('removed')).toBeNull()
    } finally {
      away = []
    }
  })

  test('a Campaign the viewer was removed from says so, until dismissed (r2 B4)', async () => {
    serveAll(answers())
    const connected = { status: 'live' as const, canWrite: true, outdated: false }
    const tree = () => (
      <SyncContext.Provider value={connected}>
        <TableNotices pathname="/pilots/p1" />
      </SyncContext.Provider>
    )
    const view = render(tree())
    expect(notice('removed')).toBeNull()
    // The Games read answers again without the Game: its Organiser removed them.
    await act(async () => {
      serveAll(answers({ 'games.listMine': [] }))
      view.rerender(tree())
    })
    expect(notice('removed')?.textContent).toContain('You are no longer in Tenacity')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Dismiss: You are no longer in/ }))
    })
    expect(notice('removed')).toBeNull()
  })
})
