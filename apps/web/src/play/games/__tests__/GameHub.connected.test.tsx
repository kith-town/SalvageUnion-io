import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * `GameHub` — a Game's own page, `/campaigns/$gameId` (ADR-052 §5): the
 * band, the roster, then two columns of sections. What this file defends:
 *
 *  - it has none of Build's controls (Import, Export, the Games select) and no
 *    container of its own
 *  - every member gets their answer queue and The Game; only the Mediator gets
 *    the admin (the invite link, Hand over, ending the game) — the server
 *    refuses the rest
 *  - only the Mediator gets Proposals you sent
 *  - `games.get` answering `null` reads as an explanation with a way back to
 *    Shelves, and still loading is not the same as not a member
 *
 * The Games reads are answered **by name** — see
 * `serverMock.ts`; the Game room serves the rest (`fakeRooms.ts`).
 */

import type { StHandOver } from 'kithtown/kith/ui/hand-over'
import type { ReactNode } from 'react'
import { createElement } from 'react'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import type { QueryAnswers } from '../../../components/__tests__/serverMock'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { answerActs, closeRooms, openRooms, serveReads } from '../../../replica/__tests__/fakeRooms'
import type { GameTab } from '../gameTabs.model'

/** Every Games call (`games:destroy`) and act on the Game's room (`safety.showStop`), in order. */
const mutations: { name: string; args: unknown }[] = []
/** Every `router.navigate(opts)` the hub made. */
const navigations: unknown[] = []

// Module scope, before the imports below: `mock.module` only affects imports
// that resolve after it runs. See `serverMock.ts` for the capture/restore rules.
/** The Game's Kith side (ADR-070), a read its section makes once, outside the room changes. */
let kithSide: unknown = { campaignId: null, table: null }
/** How many times the page read its Kith side. */
let kithReads = 0
/** What Kith.town says before a link, and what comes of one. */
const kithStart = { linked: true, away: false, tables: [] }
let kithLinked: () => unknown = () => kithSide

const serverMocks = await installServerMocks({
  call: (name, args) => {
    if (name === 'kith.table') {
      kithReads += 1
      if (kithSide instanceof Error) throw kithSide
      return kithSide
    }
    // The Discord servers a Mediator could bind a channel of: none.
    if (name === 'channelBindings.places') return { servers: [] }
    // What the page asks by itself: how this player hears about sessions.
    if (name === 'kith.hearing' && !(args as { by?: string }).by) return { by: null, email: true }
    mutations.push({ name, args })
    if (name === 'kith.start') return kithStart
    // A Kith write answers with the Game's Kith side as it now stands.
    if (name === 'kith.link') return kithLinked()
    if (name === 'kith.answer') return kithSide
    return undefined
  },
  // A router that records where Play goes. `useRouter` answers, so
  // `AppLink` renders this `Link`: a plain anchor carrying its props.
  also: {
    '@tanstack/react-router': () => ({
      Link: ({
        children,
        to,
        search = '',
        resetScroll: _resetScroll,
        ...rest
      }: {
        children: ReactNode
        to: string
        search?: string
        resetScroll?: boolean
      }) => createElement('a', { href: `${to}${search}`, ...rest }, children),
      useNavigate: () => async (opts: unknown) => {
        navigations.push(opts)
      },
      useRouter: () => ({
        // The address's query as it stands, for the `Link` above to write back.
        options: { parseSearch: (query: string) => query },
        navigate: async (opts: unknown) => {
          navigations.push(opts)
        }
      })
    })
  }
})

const { GameHub } = await import('../GameHub')
const { SyncContext } = await import('../../../replica/syncContext')
const { gameScope, serve } = await import('../../../replica/replica')
const { setSyncStatus, syncStatus } = await import('../../../replica/sync')
const { useUnits } = await import('../../../replica/units')
const { hydrateStores } = await import('../../../components/__tests__/hydrateStores')
const { CHAPTER_BAND_COLOR, ToasterMount } = await import('../../../components/index')
const { resetOwnActsForTests } = await import('../../tableNotices.model')

/** A colour as the DOM reads it back off an inline style. */
function colorOf(value: string): string {
  const probe = document.createElement('div')
  probe.style.backgroundColor = value
  return probe.style.backgroundColor
}

beforeAll(hydrateStores)

beforeEach(() => {
  mutations.length = 0
  navigations.length = 0
  openRooms('g1')
  answerActs(({ name, args }) => {
    if (name !== 'changeLog.rolls') mutations.push({ name, args })
  })
})

afterEach(() => {
  closeRooms()
  // A Delete or Leave pressed here marks its Game as the viewer's own doing.
  resetOwnActsForTests()
})

/** The Games reads answered, and the Game's room serving what the table reads answer. */
function answer(all: QueryAnswers): void {
  setQueryAnswers(all)
  serveReads('g1', all)
}

afterAll(() => {
  serverMocks.restore()
})

const GAME = {
  _id: 'g1',
  name: 'Union Crawler #430',
  templateOrigin: undefined,
  mediator: false,
  tableRunner: false,
  memberCount: 2,
  crawlerName: 'Hamlet',
  pilotCount: 4,
  mechCount: 3
}

/** Everything below `games.get`, for a viewer whose role the test sets. */
function answers(over: QueryAnswers = {}): QueryAnswers {
  return {
    'games.get': GAME,
    'entities.locate': null,
    'games.waiting': [],
    'account.me': { _id: 'u1', displayName: 'Ash' },
    'games.members': [
      { userId: 'u1', displayName: 'Ash', mediator: false, joinedAt: 1 },
      { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
    ],
    'games.listing': { pilots: [], mechs: [], crawlers: [], softLinks: [] },
    'crew.vitals': undefined,
    'downtime.state': { running: false, stepIndex: null, completedBy: [], upkeepSpent: false },
    'mediator.amMediator': false,
    // A column's "Move in…" checks its moves against your Games.
    'games.listMine': [],
    'safety.stopSign': { stop: null, mayLift: false },
    // The Game's Discord channel row (MD-20).
    'channelBindings.current': null,
    // A member's own notes from when they ran the table: none, for most.
    'plan.mine': null,
    // The table runner's plan, for the recap's next session (r6 C1).
    'plan.get': null,
    ...over
  }
}

/** The Game section's ⋯ (`More for The Game`), where Delete this Game lives. */
async function openGameMenu(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'More for The Campaign' }))
  })
}

// Async act: the roster inside flips its hydrated flag from a promise after mount.
async function renderHub(
  over: QueryAnswers & { 'kith.table'?: unknown } = {},
  tab: GameTab = 'overview'
): Promise<void> {
  const { 'kith.table': kith = { campaignId: null, table: null }, ...reads } = over
  kithSide = kith
  answer(answers(reads))
  await act(async () => {
    render(<GameHub gameId="g1" tab={tab} />)
  })
}

/** A player's own ⋯ on their row, where the Mediator's Remove lives. */
async function askToRemove(name: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `More for ${name}` }))
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from this Campaign…' }))
  })
}

/** The rail beside the open tab: `st-campaign`'s `rail` slot, its aside named The Game. */
const theRail = (): HTMLElement => {
  const rail = document.querySelector<HTMLElement>('[slot="rail"]')
  if (rail === null) throw new Error('no rail')
  expect(rail.closest('st-campaign')?.getAttribute('rail-label')).toBe('The Campaign')
  return rail
}

const heading = (name: string) => screen.queryByRole('heading', { level: 2, name })

/** An element's text as drawn: a bodyless Compact's +MORE is hidden until a chip does not fit (C5),
 * and an unpicked one's seal holds its room undrawn. */
const drawnText = (el: Element) => {
  const copy = el.cloneNode(true) as Element
  for (const hidden of copy.querySelectorAll('[hidden], [style*="visibility: hidden"]'))
    hidden.remove()
  return copy.textContent
}
describe('a Manage page in Play (ADR-052 §5, §7)', () => {
  // MD2-07: the description and the next session's day reached nobody after the invite.
  test('every member reads what the Campaign is and when the table next meets', async () => {
    const pad = (n: number) => String(n).padStart(2, '0')
    const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const now = new Date()
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3)
    await renderHub({
      'games.get': {
        ...GAME,
        description: 'Sundays, 7pm.',
        sessionDays: [day(yesterday), day(soon)]
      }
    })
    expect(screen.getByText('Sundays, 7pm.')).toBeTruthy()
    const next = screen.getByText('Next session').closest('.su-stat-cell') as HTMLElement
    expect(next.textContent).toContain(
      soon.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
    )
  })

  test('on Kith.town, the next session is the day Kith.town has, not Prep’s', async () => {
    const at = Date.now() + 5 * 86_400_000
    await renderHub({
      'games.get': { ...GAME, sessionDays: ['2999-01-01'] },
      'kith.table': {
        campaignId: 'hollow',
        table: { ...HOLLOW, next: { ...HOLLOW.next, startsAt: Math.floor(at / 1000) } }
      }
    })
    const day = new Date(at).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    })
    await waitFor(() =>
      expect(screen.getByText('Next session').closest('.su-stat-cell')?.textContent).toContain(day)
    )
  })

  test('a Campaign with no day set says nothing of a next session', async () => {
    await renderHub()
    expect(screen.queryByText('Next session')).toBeNull()
  })

  test('the Campaign’s name on Play’s band, and none of Build’s controls', async () => {
    await renderHub()
    const title = screen.getByRole('heading', { level: 1, name: 'Union Crawler #430' })
    const band = title.closest('.su-chapter-band') as HTMLElement
    expect(colorOf(band.style.getPropertyValue('--su-strip'))).toBe(
      colorOf(CHAPTER_BAND_COLOR.play)
    )
    expect(screen.queryByLabelText('Campaigns')).toBeNull()
    expect(screen.queryByRole('button', { name: /Import/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Export/ })).toBeNull()
  })

  test('the sections are Slabs (solid stamps), level 2 under the page’s h1', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true } }, 'party')
    for (const name of ['Party', 'Players']) {
      expect(heading(name)).toBeTruthy()
    }
  })
})

describe('the sections under the roster', () => {
  test('every member gets Players beside the page', async () => {
    await renderHub()

    // Downtime runs in Play, not on the Game page.
    expect(heading('Downtime')).toBeNull()
    // The table's people stand in the side half, beside the page.
    const people = screen.getByRole('heading', { level: 2, name: 'Players' })
    expect(theRail().contains(people)).toBe(true)
    const party = screen.getByRole('heading', { level: 2, name: 'Party' })
    expect(theRail().contains(party)).toBe(false)
  })

  test('a plain member gets none of the Mediator’s admin', async () => {
    await renderHub()

    // The server refuses a non-Mediator's invites.link and setMediator
    // outright, so offering either would be a control that only ever errors.
    expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull()
    // What a member may do is leave: the menu holds that and nothing of the Mediator's.
    await openGameMenu()
    expect(screen.getByRole('menuitem', { name: 'Leave this Campaign…' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Delete this Campaign…' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Campaign settings…' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Hand over…' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'New invite link…' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^More for (?!The Campaign)/ })).toBeNull()
  })

  test('a member leaves behind a confirm; their units go home, the page goes to Campaigns (MD-11)', async () => {
    await renderHub()
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Leave this Campaign…' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Your Pilots and Mechs go back to your Builder.')
    expect(mutations).toHaveLength(0)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))
    })
    expect(mutations).toEqual([{ name: 'games.removeMember', args: { gameId: 'g1' } }])
    expect(navigations).toEqual([{ to: '/campaigns' }])
  })

  // r7 C2 (LG7-02, LG7-20): Members name a Pilot as Party does, and Remove names both.
  test('Players name a Pilot by callsign, and Remove names the person and their Pilot', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: 'Sam', mediator: false, joinedAt: 2 }
      ],
      'games.listing': {
        pilots: [
          { _id: 'p3', appId: 'p3', ownerId: 'u2', body: { callsign: 'Pumpkin', name: 'Ana Vex' } }
        ],
        mechs: [],
        crawlers: [],
        softLinks: []
      }
    })
    const members = screen.getByRole('list', { name: 'Players' })
    expect(members.textContent).toContain('Pumpkin')
    expect(members.textContent).not.toContain('Ana Vex')
    await askToRemove('Sam')
    const dialog = within(screen.getByRole('alertdialog'))
    expect(dialog.getByRole('heading', { name: 'Remove Sam (Pumpkin)?' })).toBeTruthy()
    expect(dialog.getByRole('button', { name: 'Remove Sam (Pumpkin)' })).toBeTruthy()
  })

  test('a link reset with a removal is the one Invite shows next', async () => {
    const { SyncContext } = await import('../../../replica/syncContext')
    answer(
      answers({
        'games.get': { ...GAME, mediator: true },
        'games.members': [
          { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
          { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
        ]
      })
    )
    await act(async () => {
      render(
        <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
          <GameHub gameId="g1" />
        </SyncContext.Provider>
      )
    })
    mutations.length = 0
    await askToRemove('Beefcake')
    const removing = within(screen.getByRole('alertdialog'))
    fireEvent.click(removing.getByText('Make a new invite link too'))
    await act(async () => {
      fireEvent.click(removing.getByRole('button', { name: 'Remove Beefcake' }))
    })
    expect(mutations.map(m => m.name)).toEqual(['games.removeMember', 'invites.reset'])
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Invite' }))
    })
    expect(mutations.at(-1)?.name).toBe('invites.link')
  })

  test('a player on Kith.town who has not signed in here is listed, and may be taken off', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.waiting': [{ person: 'k-lee', name: 'Lee' }]
    })
    const members = within(screen.getByRole('list', { name: 'Players' }))
    expect(members.getByText('Lee').closest('li')?.textContent).toContain('Not signed in here yet')
    await askToRemove('Lee')
    const removing = within(screen.getByRole('alertdialog'))
    expect(removing.getByText(/They haven’t signed in here yet/)).toBeTruthy()
    await act(async () => {
      fireEvent.click(removing.getByRole('button', { name: 'Remove Lee' }))
    })
    expect(mutations).toEqual([
      { name: 'games.removeMember', args: { gameId: 'g1', userId: 'k-lee' } }
    ])
  })

  test('the Mediator removes a member, and renames and describes the Campaign (MD-11, MD-12)', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
      ]
    })
    // Nobody removes the Mediator, themselves included.
    expect(screen.queryByRole('button', { name: 'More for Ash' })).toBeNull()
    await askToRemove('Beefcake')
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove Beefcake' })
      )
    })
    // LG4-04: the link is the whole table's, and stays unless the Mediator ticks the box.
    expect(mutations).toEqual([
      { name: 'games.removeMember', args: { gameId: 'g1', userId: 'u2' } }
    ])
    expect(navigations).toEqual([])

    mutations.length = 0
    await askToRemove('Beefcake')
    const removing = within(screen.getByRole('alertdialog'))
    const tick = removing.getByRole('checkbox', { name: 'Make a new invite link too' })
    expect((tick as HTMLInputElement).checked).toBe(false)
    // MD4-11: the words beside the box toggle it.
    fireEvent.click(removing.getByText('Make a new invite link too'))
    expect((tick as HTMLInputElement).checked).toBe(true)
    await act(async () => {
      fireEvent.click(removing.getByRole('button', { name: 'Remove Beefcake' }))
    })
    expect(mutations).toEqual([
      { name: 'games.removeMember', args: { gameId: 'g1', userId: 'u2' } },
      { name: 'invites.reset', args: { gameId: 'g1' } }
    ])

    mutations.length = 0
    await askToRemove('Beefcake')
    // It arrives unticked again.
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove Beefcake' })
      )
    })
    expect(mutations).toEqual([
      { name: 'games.removeMember', args: { gameId: 'g1', userId: 'u2' } }
    ])

    mutations.length = 0
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Campaign settings…' }))
    const settings = within(screen.getByRole('alertdialog'))
    // The name is renamed on the band, not here (r8 C4, MD8-29).
    expect(settings.queryByLabelText('Name')).toBeNull()
    fireEvent.change(settings.getByLabelText('Description'), { target: { value: 'A long haul.' } })
    await act(async () => {
      fireEvent.click(settings.getByRole('button', { name: 'Save' }))
    })
    expect(mutations).toEqual([
      {
        name: 'games.update',
        args: { gameId: 'g1', description: 'A long haul.' }
      }
    ])
  })

  test('the Mediator gets one button, Invite, and the rest in the menu', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true } }, 'party')

    expect(within(theRail()).getByRole('button', { name: 'Invite' })).toBeTruthy()
    // The address waits behind Invite, and nothing rarer is a button of its own.
    expect(screen.queryByText(/\/campaigns\/invite\//)).toBeNull()
    expect(screen.queryByRole('button', { name: /Hand over|New link/ })).toBeNull()
    await openGameMenu()
    for (const item of ['New invite link…', 'Hand over…', 'Delete this Campaign…']) {
      expect(screen.getByRole('menuitem', { name: item })).toBeTruthy()
    }
    // Each member is a small social card in the page's sidebar (R50): their
    // name, their roles as chips, none of their units.
    const sidebar = theRail()
    const members = within(sidebar).getByRole('list', { name: 'Players' })
    // The Mediator is in it with a Pilot of their own.
    expect(within(members).getByText('Ash (you)')).toBeTruthy()
    expect(within(members).getByText('Beefcake')).toBeTruthy()
    expect(members.querySelector('[data-entity-linked]')).toBeNull()
    // R56: a person's name is never cut; the list wraps their chips under it.
    expect(members.hasAttribute('data-names-whole')).toBe(true)
  })

  test('alone at the table, Hand over rests and says why', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [{ userId: 'u1', displayName: null, mediator: true, joinedAt: 1 }]
    })
    // The Mediator with no Pilot is named over the box, and nobody else is here.
    expect(screen.getByRole('list', { name: 'Players' }).children).toHaveLength(0)
    expect(screen.queryByText('Crewmate (you)')).toBeNull()
    await openGameMenu()
    const handOver = screen.getByRole('menuitem', { name: /^Hand over…/ })
    expect(handOver.getAttribute('aria-disabled')).toBe('true')
    expect(handOver.textContent).toContain('Needs another member first')
  })

  test('the Mediator renames the Campaign in place, on its band (r6 C9)', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true }
    })
    // The heading is the name alone, its Rename beside it (r8 C4, LG8-22).
    expect(screen.getByRole('heading', { level: 1, name: GAME.name })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: `Rename ${GAME.name}` }))
    const field = screen.getByRole('textbox', { name: 'Campaign name' }) as HTMLInputElement
    expect(field.value).toBe(GAME.name)
    fireEvent.change(field, { target: { value: 'Rust Coast' } })
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Enter' })
    })
    expect(mutations).toContainEqual({
      name: 'games.update',
      args: { gameId: 'g1', name: 'Rust Coast' }
    })
  })

  test('a player reads the Campaign’s name and cannot rename it', async () => {
    await renderHub({})
    expect(screen.queryByRole('button', { name: /^Rename / })).toBeNull()
  })

  test('members with no name go by their joining order, never one word for all (r6 C11)', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: null, mediator: false, joinedAt: 2 },
        { userId: 'u3', displayName: null, mediator: false, joinedAt: 3 }
      ]
    })
    const members = screen.getByRole('list', { name: 'Players' })
    expect(within(members).getByText('Player 2')).toBeTruthy()
    expect(within(members).getByText('Player 3')).toBeTruthy()
    expect(within(members).queryByText('Crewmate')).toBeNull()
  })

  test('Hand over is one call: the room stands the old Mediator down with it', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
      ]
    })
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hand over…' }))
    const dialog = document.querySelector('st-hand-over') as StHandOver
    expect(dialog).toMatchObject({
      open: true,
      gm: 'Mediator',
      players: [{ accountId: 'u2', name: 'Beefcake' }]
    })
    expect(mutations).toHaveLength(0)

    await act(async () => {
      const detail = { accountId: 'u2', name: 'Beefcake' }
      dialog.dispatchEvent(new CustomEvent('st-hand-over', { detail }))
    })
    expect(mutations).toEqual([
      { name: 'games.setMediator', args: { gameId: 'g1', userId: 'u2', mediator: true } }
    ])
    expect(dialog.open).toBe(false)
  })

  // MD4-17: the notes that "stay with you" had no door once Prep left the page.
  test('a former Mediator reads the notes they wrote, read-only; nobody else gets the door', async () => {
    await renderHub()
    expect(heading('Your notes from when you ran it')).toBeNull()
    cleanup()
    await renderHub({
      'plan.mine': {
        notes: 'Vex works for the corpo.',
        sessions: [{ date: '2026-12-01', note: 'Ambush at dusk.' }, { note: 'Loose end.' }]
      }
    })
    expect(heading('Your notes from when you ran it')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Read your notes' }))
    })
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Vex works for the corpo.')).toBeTruthy()
    expect(dialog.getByText('Ambush at dusk.')).toBeTruthy()
    expect(dialog.getByText('Loose end.')).toBeTruthy()
    expect(dialog.queryByRole('textbox')).toBeNull()
    expect(dialog.queryByRole('button', { name: /^Edit/ })).toBeNull()
  })

  test('ending the game asks first, says where everything lands, and then shows your Campaigns', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true } })

    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete this Campaign…' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain(
      'Deleted for good: the party list, the invite link, your notes, session plans and the log.'
    )
    expect(dialog.textContent).toContain('everyone’s Pilots and Mechs go back to their Builder')
    expect(dialog.textContent).toContain('Hamlet and anything unassigned go to yours.')
    expect(dialog.textContent).toContain('NPCs and encounters go back to whoever made them.')
    expect(mutations).toHaveLength(0)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Campaign' }))
    })
    expect(mutations).toEqual([{ name: 'games.destroy', args: { gameId: 'g1' } }])
    expect(navigations).toEqual([{ to: '/campaigns' }])
  })

  // LG4-03: the dialog said "their Pilots and Mechs go back", the Game's own with them.
  test('removing a player names what goes home and which of the Campaign’s own stay', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true, templateUnitIds: ['s-hotdog', 's-mazona'] },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: 'Cy', mediator: false, joinedAt: 2 }
      ],
      'games.listing': {
        pilots: [
          { _id: 's-hotdog', appId: 's-hotdog', ownerId: 'u2', body: { callsign: 'Hotdog' } },
          { _id: 's-own', appId: 's-own', ownerId: 'u2', body: { callsign: 'Wrench' } },
          { _id: 's-else', appId: 's-else', ownerId: 'u1', body: { callsign: 'Mine' } }
        ],
        mechs: [{ _id: 's-mazona', appId: 's-mazona', ownerId: 'u2', body: { name: 'Mazona' } }],
        crawlers: [],
        softLinks: []
      }
    })
    await askToRemove('Cy')
    const dialog = within(screen.getByRole('alertdialog'))
    expect(dialog.getByText('Goes back to their Builder: Wrench.')).toBeTruthy()
    // r8 C6 (LG8-13): rejoining hands them back, and the dialog says so.
    expect(dialog.getByText('They’ll get these back if they rejoin: Hotdog, Mazona.')).toBeTruthy()
  })

  // MD2-02: a template tried and deleted left its thirteen units in the Builder.
  // MD4-10, MD4-11: the offer arrives unticked, and says where they go if it stays so.
  test('a template Campaign offers to take its untouched units, unticked, and says where they go', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true, templateUnits: { came: 13, untouched: 13 } }
    })
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete this Campaign…' }))
    const also = screen.getByRole('checkbox', {
      name: 'Also delete the 13 units it came with?'
    }) as HTMLInputElement
    expect(also.checked).toBe(false)
    const dialog = within(screen.getByRole('alertdialog'))
    expect(dialog.getByText(/anything unassigned go/)).toBeTruthy()
    // The words beside the box toggle it.
    fireEvent.click(dialog.getByText('Also delete the 13 units it came with?'))
    expect(also.checked).toBe(true)
    expect(dialog.queryByText(/anything unassigned go/)).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Campaign' }))
    })
    expect(mutations).toEqual([
      { name: 'games.destroy', args: { gameId: 'g1', dropTemplateUnits: true } }
    ])
  })

  test('with one of them changed the offer is unticked and counts only the untouched', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true, templateUnits: { came: 13, untouched: 11 } }
    })
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete this Campaign…' }))
    const also = screen.getByRole('checkbox', {
      name: 'Also delete the 11 units it came with that nobody has changed?'
    }) as HTMLInputElement
    expect(also.checked).toBe(false)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Campaign' }))
    })
    expect(mutations).toEqual([{ name: 'games.destroy', args: { gameId: 'g1' } }])
  })

  // MD4-10: eleven "X is now assigned to you" toasts, one a unit.
  test('deleting says once how many units moved to your Builder', async () => {
    answer(
      answers({
        'games.get': { ...GAME, mediator: true },
        'games.listing': {
          pilots: [
            { _id: 's-a', appId: 's-a', ownerId: null, body: { callsign: 'A' } },
            { _id: 's-b', appId: 's-b', ownerId: 'u2', body: { callsign: 'B' } }
          ],
          mechs: [{ _id: 's-m', appId: 's-m', ownerId: null, body: { name: 'M' } }],
          crawlers: [{ _id: 's-c', appId: 's-c', body: { name: 'Hamlet' } }],
          softLinks: []
        }
      })
    )
    await act(async () => {
      render(
        <>
          <ToasterMount />
          <GameHub gameId="g1" />
        </>
      )
    })
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete this Campaign…' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Campaign' }))
    })
    expect(
      await screen.findByText('Union Crawler #430 is deleted. 3 units moved to your Builder.')
    ).toBeTruthy()
  })

  test('a game with no crawler does not promise one', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true, crawlerName: null, pilotCount: 0 } })
    await openGameMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete this Campaign…' }))

    expect(screen.getByText(/Anything unassigned goes to yours\./)).toBeTruthy()
  })
})

describe('the seats, on the Pilots rows', () => {
  test('each pilot carries its HP and mech, and the head counts the players with one', async () => {
    await renderHub(
      {
        'games.members': [
          { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
          { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
        ],
        'games.listing': {
          pilots: [
            { _id: 'p1', appId: 'a-p1', ownerId: 'u2', body: { id: 'a-p1', callsign: 'Pickle' } },
            { _id: 'p2', appId: 'a-p2', ownerId: null, body: { id: 'a-p2', callsign: 'Hotdog' } }
          ],
          mechs: [
            { _id: 'm1', appId: 'a-m1', ownerId: 'u2', body: { id: 'a-m1', name: 'Spectrum' } }
          ],
          crawlers: [],
          softLinks: [
            { type: 'mech-to-pilot', from: { id: 'a-m1' }, to: { id: 'a-p1' }, gameId: 'g1' }
          ]
        },
        // The server's derived maxima; an absent current HP is full.
        'crew.vitals': {
          viewerId: 'u1',
          mechs: [{ _id: 'm1', linkId: 'a-m1', techLevel: 2 }],
          pilots: [
            { _id: 'p1', currentHP: 4, maxHP: 10, mechId: 'a-m1' },
            { _id: 'p2', currentHP: null, maxHP: 8 }
          ]
        }
      },
      'party'
    )

    const crew = screen.getByRole('region', { name: 'Party' })
    const plate = (name: string) => within(crew).getByRole('region', { name })
    // A pilot's plate: their mech, its Tech Level, their HP.
    const pickle = plate('Pickle')
    expect(pickle.textContent).toContain('Spectrum')
    expect(pickle.textContent).not.toContain('on foot')
    expect(pickle.querySelector('.su-crew-plate__line')?.textContent).toMatch(/2$/)
    expect(within(pickle).getByRole('img', { name: 'HP 4 of 10' })).toBeTruthy()
    // A piloted mech rides its pilot's line only, never a line of its own.
    expect(drawnText(crew).split('Spectrum')).toHaveLength(2)
    // An absent current HP is full.
    expect(within(plate('Hotdog')).getByRole('img', { name: 'HP 8 of 8' })).toBeTruthy()
    // The head's tally counts the players, not the Pilots: the Mediator needs none (r5 B14).
    expect(crew.querySelector('.su-rule-head__tally')?.textContent).toBe('1/1With a Pilot')
    expect(crew.querySelector('.su-rule-head__tally')?.getAttribute('title')).toBe(
      '1 of 1 player has a Pilot.'
    )
    // No presence column: nothing writes it, and a false "Here" is worse than none.
    expect(screen.queryByText(/^(Here|Away)$/)).toBeNull()
  })
})

// MD2-10: a template Game listed every mech twice.
describe('a free pair, as a template’s arrive', () => {
  const pair = (mechOwner: string | null) => ({
    pilots: [{ _id: 'p2', appId: 'a-p2', ownerId: null, body: { id: 'a-p2', callsign: 'Hotdog' } }],
    mechs: [{ _id: 'm2', appId: 'a-m2', ownerId: mechOwner, body: { id: 'a-m2', name: 'Mule' } }],
    crawlers: [],
    softLinks: [{ type: 'mech-to-pilot', from: { id: 'a-m2' }, to: { id: 'a-p2' }, gameId: 'g1' }]
  })

  test('the mech is listed on its pilot’s line only, not under Mechs with no Pilot', async () => {
    await renderHub({ 'games.listing': pair(null) }, 'party')
    const crew = screen.getByRole('region', { name: 'Party' })
    expect(drawnText(crew)).toContain('Mule')
    expect(drawnText(crew).split('Mule')).toHaveLength(2)
    expect(within(crew).queryByText('Mechs with no Pilot')).toBeNull()
  })

  // A seat left aboard when Play went away is no word on where they are now.
  test('a seat left aboard another Mech changes nothing', async () => {
    await renderHub(
      {
        'games.listing': pair(null),
        'crew.vitals': {
          viewerId: 'u1',
          mechs: [],
          pilots: [{ _id: 'p2', currentHP: null, maxHP: 8, boarded: true, mechId: 'a-m9' }]
        }
      },
      'party'
    )
    const crew = drawnText(screen.getByRole('region', { name: 'Party' }))
    expect(crew).toContain('Mule')
    expect(crew).not.toContain('aboard')
  })

  // r8 C5 (LG8-09): taken by another player, it leaves its old Pilot's line.
  test('held apart from its pilot, the mech keeps a line of its own, and only that', async () => {
    await renderHub({ 'games.listing': pair('u2') }, 'party')
    const crew = screen.getByRole('region', { name: 'Party' })
    expect(drawnText(crew).split('Mule')).toHaveLength(2)
    expect(drawnText(within(crew).getByRole('region', { name: 'Hotdog' }))).not.toContain('Mule')
  })
})

// MD-20: the Game's page and its settings had no word of the Discord channel.
describe('the Discord channel on the Campaign page', () => {
  /** Connected, so the bound channel is read. */
  async function renderLive(over: QueryAnswers = {}): Promise<void> {
    answer(answers(over))
    await act(async () => {
      render(
        <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
          <GameHub gameId="g1" />
        </SyncContext.Provider>
      )
    })
  }

  test('a player is told nothing of it: a Campaign needs no Discord', async () => {
    await renderLive()
    expect(within(theRail()).queryAllByText('Discord channel')).toHaveLength(0)
    await openGameMenu()
    expect(screen.queryByRole('menuitem', { name: /Discord/ })).toBeNull()
  })

  test('the Mediator’s set-up waits in the ⋯ menu, said to be optional, and nowhere on the page', async () => {
    await renderLive({ 'games.get': { ...GAME, mediator: true } })
    expect(within(theRail()).queryAllByText('Discord channel')).toHaveLength(0)
    await openGameMenu()
    const row = screen.getByRole('menuitem', { name: /Discord channel…/ })
    expect(row.textContent).toContain('Optional')
    await act(async () => {
      fireEvent.click(row)
    })
    expect(screen.getByRole('dialog', { name: /Discord channel/ })).toBeTruthy()
  })

  test('a dropped connection shuts its dialog, and coming back does not open it', async () => {
    answer(answers({ 'games.get': { ...GAME, mediator: true } }))
    const at = (status: 'live' | 'offline') => (
      <SyncContext.Provider value={{ status, canWrite: status === 'live', outdated: false }}>
        <GameHub gameId="g1" />
      </SyncContext.Provider>
    )
    const page = await act(async () => render(at('live')))
    await openGameMenu()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Discord channel…/ }))
    })
    const shown = () => screen.queryAllByRole('dialog', { name: /Discord channel/ }).length
    expect(shown()).toBe(1)
    await act(async () => page.rerender(at('offline')))
    expect(shown()).toBe(0)
    await act(async () => page.rerender(at('live')))
    expect(shown()).toBe(0)
  })

  test('once one is bound the menu names the channel', async () => {
    await renderLive({
      'games.get': { ...GAME, mediator: true },
      'channelBindings.current': { channelName: 'salvage-run', boundAt: 1, own: false }
    })
    await openGameMenu()
    expect(screen.getByRole('menuitem', { name: /Discord channel…/ }).textContent).toContain(
      '#salvage-run'
    )
  })
})

describe('the Mediator on the Campaign page', () => {
  test('a player gets no Mediator door', async () => {
    await renderHub()
    expect(screen.queryByText('You mediate')).toBeNull()
    // Their way in is the player's Play button, not the Mediator's link.
    expect(screen.queryByRole('link', { name: 'Mediate' })).toBeNull()
    expect(heading('Proposals you sent')).toBeNull()
    expect(heading('Your prep')).toBeNull()
  })

  test('the Mediator’s Prep is a tab, its sections on it at once (MD-02, MD-24)', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true, tableRunner: true } }, 'prep')
    expect(screen.getByRole('link', { name: 'Prep' }).getAttribute('aria-current')).toBe('page')
    for (const name of [/Encounters/, /NPCs/])
      expect(screen.getByRole('region', { name })).toBeTruthy()
  })

  test('a player has no Prep tab, and a link to it opens Overview', async () => {
    await renderHub({}, 'prep')
    expect(screen.queryByRole('link', { name: 'Prep' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page')
    expect(screen.queryByRole('region', { name: /Encounters/ })).toBeNull()
  })
})

describe('who plays whom', () => {
  test('each person in The Campaign wears the pilots they play; a plate wears its Class', async () => {
    await renderHub(
      {
        'games.listing': {
          pilots: [
            {
              _id: 'p1',
              appId: 'a-p1',
              ownerId: 'u2',
              body: { id: 'a-p1', name: 'Pickle', classRef: 'hacker' }
            }
          ],
          mechs: [],
          crawlers: [],
          softLinks: []
        }
      },
      'party'
    )
    const game = screen.getByRole('region', { name: 'Players' })
    const beefcake = [...game.querySelectorAll('li')].find(li =>
      li.textContent?.includes('Beefcake')
    )
    expect(beefcake?.textContent).toContain('Pickle')
    // The plate wears its Class, and names who holds it.
    const crew = screen.getByRole('region', { name: 'Party' })
    expect(drawnText(crew)).toContain('Hacker')
    const pickle = within(crew).getByRole('region', { name: 'Pickle' })
    expect(within(pickle).getByText('Beefcake')).toBeTruthy()
  })
})

describe('the Mediator before they have proposed anything', () => {
  test('a Campaign with nothing on Overview stays on Party when its room drops', async () => {
    await renderHub({
      'games.get': { ...GAME, mediator: true },
      'games.members': [
        { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
        { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
      ]
    })
    const open = () =>
      document.querySelector('.su-game-tabs [aria-current="page"]')?.textContent ?? ''
    expect(open()).toBe('Party')
    await act(async () => closeRooms())
    expect(open()).toBe('Party')
  })

  test('Overview stays for a player whose Pilot has just landed', async () => {
    await renderHub()
    const open = () =>
      document.querySelector('.su-game-tabs [aria-current="page"]')?.textContent ?? ''
    expect(open()).toBe('Overview')
    await act(async () =>
      answer(
        answers({
          'games.listing': {
            pilots: [{ _id: 'p1', ownerId: 'u1', data: { callsign: 'Pumpkin' } }],
            mechs: [],
            crawlers: [],
            softLinks: []
          }
        })
      )
    )
    expect(open()).toBe('Overview')
  })

  test('has no empty queue on Overview, theirs or the ones they sent', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true } })
    expect(heading('Proposals you sent')).toBeNull()
    expect(heading('Awaiting your answer')).toBeNull()
  })
})

describe('Overview, for a player with no Pilot here', () => {
  // The Builder is this suite's to fill, whatever an earlier file left in it.
  const emptyBuilder = () => {
    cleanup()
    useUnits.setState({ pilots: [] })
  }
  beforeEach(emptyBuilder)
  afterEach(emptyBuilder)
  const box = () => screen.queryByRole('region', { name: 'You’re in. Bring a Pilot.' })
  const free = { _id: 'p2', appId: 'a-p2', ownerId: null, body: { id: 'a-p2', callsign: 'Hotdog' } }
  const mine = { _id: 'p1', appId: 'a-p1', ownerId: 'u1', body: { id: 'a-p1', callsign: 'Pickle' } }
  const listing = (...pilots: unknown[]) => ({
    'games.listing': { pilots, mechs: [], crawlers: [], softLinks: [] }
  })

  test('with a free Pilot in the Campaign, the one button goes to Party', async () => {
    await renderHub(listing(free))
    const button = within(box() as HTMLElement).getByRole('link')
    expect(button.textContent).toBe('Choose a Pilot')
    expect(button.getAttribute('href')).toBe('/campaigns/g1?tab=party')
  })

  test('with none free and none in their Builder, it makes one for this Campaign', async () => {
    await renderHub(listing())
    expect(
      within(box() as HTMLElement)
        .getByRole('link')
        .getAttribute('href')
    ).toBe('/pilots/new?game=g1')
  })

  test('with one of their own in the Builder, the button brings it, and no other is offered', async () => {
    useUnits.setState({ pilots: [pilotFixture({ id: 'mine', name: 'Wrench' })] })
    await renderHub(listing())
    expect(within(box() as HTMLElement).getAllByRole('button')).toHaveLength(1)
    expect(
      within(box() as HTMLElement).getByRole('button', { name: 'Add from Builder' })
    ).toBeTruthy()
  })

  const DEADLY = Array(6).fill({ severity: 'major', note: '' })

  test('in a Campaign that follows another, the living Pilots they still have there come first', async () => {
    const pilots = [
      pilotFixture({ id: 'kept', name: 'Wrench', gameId: 'old' }),
      pilotFixture({ id: 'fell', name: 'Gauge', gameId: 'old', injuries: DEADLY })
    ]
    const theirs = (row: (typeof pilots)[number]) => ({
      table: 'pilot' as const,
      row,
      version: 1,
      owner: 'u1'
    })
    serve(gameScope('old'), ['pilot'], pilots.map(theirs))
    const was = syncStatus()
    setSyncStatus('live')
    try {
      const side = { campaignId: 'k1', table: null, follows: 'old' }
      await renderHub({ ...listing(free), 'kith.table': side })
      const ways = () =>
        within(box() as HTMLElement)
          .getAllByRole('button')
          .map(button => button.textContent)
      await waitFor(() => expect(ways()).toEqual(['Bring Wrench', 'Add from Builder']))
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Bring Wrench' }))
      })
      await waitFor(() => expect(mutations.map(({ name }) => name)).toContain('entities.move'))
      expect(JSON.stringify(mutations)).toContain('kept')
    } finally {
      serve(gameScope('old'), ['pilot'], [])
      setSyncStatus(was)
    }
  })

  test('gone once they have one, and never asked of the Mediator', async () => {
    await renderHub(listing(mine))
    expect(box()).toBeNull()
    cleanup()
    const members = [
      { userId: 'u1', displayName: 'Ash', mediator: true, joinedAt: 1 },
      { userId: 'u2', displayName: 'Beefcake', mediator: false, joinedAt: 2 }
    ]
    await renderHub({
      ...listing(),
      'games.get': { ...GAME, mediator: true, description: 'Sundays, 7pm.' },
      'games.members': members
    })
    expect(box()).toBeNull()
    // The Mediator without a Pilot is no gap in the count.
    expect(screen.getByText('0 of 1 player has a Pilot.')).toBeTruthy()
    expect(screen.getByText(/Still to come: Beefcake\./)).toBeTruthy()
    expect(theRail().textContent).toContain('No character yetBeefcake')
  })
})

describe('a game the viewer is not in', () => {
  test('explains itself, and offers the way back to your Campaigns, instead of rendering the table', async () => {
    await renderHub({ 'games.get': null })

    expect(screen.getByText(/Ask the Mediator for an invite link\./)).toBeTruthy()
    expect(screen.getByText(/invite link/i)).toBeTruthy()
    expect(heading('Party')).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to Campaigns' }).getAttribute('href')).toBe(
      '/campaigns/'
    )
  })

  test('still loading is not the same as not a member', async () => {
    await renderHub({ 'games.get': undefined })

    expect(screen.getByRole('status', { name: /Loading this Campaign/i })).toBeTruthy()
    expect(screen.queryByText(/Ask the Mediator for an invite link\./)).toBeNull()
  })
})

describe('before the Campaign answers', () => {
  test('until the Game answers, its name and tabs are the Games list’s, else this browser’s', async () => {
    const band = () => screen.getByRole('heading', { level: 1 }).textContent
    setQueryAnswers({ ...answers(), 'games.get': undefined, 'games.listMine': [GAME] })
    await act(async () => {
      render(<GameHub gameId="g1" />)
    })
    expect(band()).toContain(GAME.name)
    expect(screen.getByRole('link', { name: 'Party' })).toBeTruthy()
    cleanup()

    localStorage.setItem('su:session', 's')
    localStorage.setItem('su:last-game', JSON.stringify({ id: 'g1', name: 'Kept', mediator: true }))
    try {
      setQueryAnswers({ ...answers(), 'games.get': undefined, 'games.listMine': undefined })
      await act(async () => {
        render(<GameHub gameId="g1" />)
      })
      expect(band()).toContain('Kept')
    } finally {
      localStorage.removeItem('su:session')
      localStorage.removeItem('su:last-game')
    }
  })
})

const HOLLOW = {
  campaignId: 'hollow',
  name: 'The Hollow Crown',
  url: 'https://kith.town/table/campaign/hollow',
  member: true,
  runs: false,
  channel: null,
  upcoming: [],
  recent: [
    { sessionId: 's-2', number: 2, startsAt: 1_700_100_000, title: null, recaps: [] },
    {
      sessionId: 's-1',
      number: 1,
      startsAt: 1_700_000_000,
      title: 'Into the Hollow',
      recaps: [
        {
          author: { id: '1', name: 'Sam', avatarUrl: null },
          body: 'We salvaged the crawler.',
          writtenAt: 1_700_010_000
        }
      ]
    }
  ],
  next: {
    sessionId: 's-3',
    title: 'Session 3',
    startsAt: 1_800_000_000,
    tally: { in: 2, maybe: 1, out: 0 },
    canAnswer: true,
    myIntent: 'in'
  }
}

/** The kit's Kith section on the page, and the campaign it was handed. */
function kithCard() {
  const card = document.querySelector('st-campaign-card') as
    | (HTMLElement & { variant?: string; campaign?: Record<string, unknown> })
    | null
  if (!card) throw new Error('no Kith section')
  return card
}

describe('Kith (ADR-070)', () => {
  const renderKith = (over: Parameters<typeof renderHub>[0]) => renderHub(over, 'kith')

  test('a Campaign not linked yet says so, and only its Mediator can link it', async () => {
    await renderKith({
      'games.get': { ...GAME, mediator: true, tableRunner: true },
      'kith.table': { campaignId: null, table: null, why: 'setup' }
    })
    expect(screen.getByRole('button', { name: 'Link to Kith.town' })).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(document.querySelector('st-campaign-card')).toBeNull()
    // Its Mediator can neither hide the section nor take the Game off Kith.town.
    expect(screen.queryByRole('button', { name: /Hide/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Stop running it/ })).toBeNull()
    cleanup()
    await renderKith({ 'kith.table': { campaignId: null, table: null, why: 'setup' } })
    expect(screen.getByText(/Ask your Mediator to link it/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Link to Kith.town' })).toBeNull()
  })

  /** The kit's link dialog, open on the unlinked Campaign's tab. */
  async function askToLink() {
    await renderKith({
      'games.get': { ...GAME, mediator: true, tableRunner: true },
      'kith.table': { campaignId: null, table: null, why: 'setup' }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Link to Kith.town' }))
    })
    const dialog = document.querySelector('st-link-dialog')
    if (dialog === null) throw new Error('no link dialog')
    const press = (event: string) =>
      act(async () => {
        dialog.dispatchEvent(new CustomEvent(event, { detail: { campaignId: null } }))
      })
    return { dialog, press }
  }

  test('its Mediator links it in the dialog, and the tab shows what Kith.town has', async () => {
    kithLinked = () => ({ campaignId: 'hollow', table: HOLLOW })
    const { dialog, press } = await askToLink()
    expect(dialog).toMatchObject({ open: true, existing: true, linked: true, away: false })
    await press('st-link')
    expect(mutations).toContainEqual({ name: 'kith.link', args: { gameId: 'g1' } })
    await waitFor(() => kithCard())
  })

  test('a link that waits for a sign-in on Kith.town, or that it refused, says so in the dialog', async () => {
    kithLinked = () => ({ campaignId: null, table: null, why: 'setup', signIn: true })
    const { dialog, press } = await askToLink()
    await press('st-link')
    expect(dialog).toMatchObject({ open: true, signedOut: true })
    expect(dialog.error).toMatch(/Sign in to Kith\.town once/)
    kithLinked = () => {
      throw new Error('a defect')
    }
    await press('st-cancel')
    expect(dialog.open).toBe(false)
    cleanup()
    const again = await askToLink()
    await again.press('st-link')
    expect(again.dialog.error).toMatch(/may not have been linked/)
    expect(again.dialog.error).not.toContain('defect')
  })

  test('a player on a linked Campaign is asked how they want to hear; its Mediator, or one not on Kith.town, is not', async () => {
    const linked = { campaignId: 'hollow', table: HOLLOW }
    await renderHub({ 'kith.table': linked })
    const asks = document.querySelector('st-hear-how') as HTMLElement & {
      send: (by: string | null) => Promise<unknown>
    }
    await act(async () => void (await asks.send('discord')))
    expect(mutations).toContainEqual({
      name: 'kith.hearing',
      args: { gameId: 'g1', by: 'discord', timezone: expect.any(String) }
    })
    cleanup()
    await renderHub({
      'games.get': { ...GAME, mediator: true, tableRunner: true },
      'kith.table': linked
    })
    expect(document.querySelector('st-hear-how')).toBeNull()
    cleanup()
    await renderHub({ 'kith.table': { campaignId: null, table: null } })
    expect(document.querySelector('st-hear-how')).toBeNull()
  })

  test('everything of Kith.town’s is on its own tab, and nothing of it on any other', async () => {
    await renderKith({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    await waitFor(() => kithCard())
    expect(theRail().contains(kithCard())).toBe(false)
    for (const tab of ['overview', 'party'] as const) {
      cleanup()
      // Another tab still reads the Kith side (a seated player's Kith seat is kept), and shows none of it.
      kithReads = 0
      await renderHub({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } }, tab)
      await screen.findByRole('region', { name: 'Party' })
      await waitFor(() => expect(kithReads).toBe(1))
      expect(document.querySelector('st-campaign-card')).toBeNull()
      expect(heading('Kith.town')).toBeNull()
    }
  })

  test('its tab says so while the next session wants your answer', async () => {
    const asked = { ...HOLLOW, next: { ...HOLLOW.next, myIntent: null } }
    await renderHub({ 'kith.table': { campaignId: 'hollow', table: asked } })
    expect(
      await screen.findByRole('link', {
        name: /^Kith\.town ?, say if you can make the next session$/
      })
    ).toBeTruthy()
    cleanup()
    await renderHub({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    expect(screen.getByRole('link', { name: 'Kith.town' })).toBeTruthy()
  })

  test('its tab says Kith.town could not be read, with no connection to ask it', async () => {
    const { SyncContext } = await import('../../../replica/syncContext')
    answer(answers({}))
    await act(async () => {
      render(
        <SyncContext.Provider value={{ status: 'offline', canWrite: false, outdated: false }}>
          <GameHub gameId="g1" tab="kith" />
        </SyncContext.Provider>
      )
    })
    expect(screen.getByText(/Kith\.town is down/)).toBeTruthy()
  })

  test('a line that drops leaves the name being typed, unsaved, in its field', async () => {
    const { SyncContext } = await import('../../../replica/syncContext')
    const as = (status: 'offline' | 'live') => (
      <SyncContext.Provider value={{ status, canWrite: status === 'live', outdated: false }}>
        <GameHub gameId="g1" />
      </SyncContext.Provider>
    )
    answer(answers({ 'games.get': { ...GAME, mediator: true, tableRunner: true } }))
    const view = await act(async () => render(as('live')))
    fireEvent.click(screen.getByRole('button', { name: `Rename ${GAME.name}` }))
    fireEvent.change(screen.getByDisplayValue(GAME.name), { target: { value: 'Rust R' } })
    await act(async () => view.rerender(as('offline')))
    fireEvent.blur(screen.getByDisplayValue('Rust R'))
    expect(screen.getByDisplayValue('Rust R')).toBeTruthy()
    expect(mutations.filter(m => m.name === 'games.update')).toEqual([])
  })

  test('opened offline, the Kith section is asked for once the connection is back, and again after each loss', async () => {
    kithReads = 0
    const { SyncContext } = await import('../../../replica/syncContext')
    const as = (status: 'offline' | 'live') => (
      <SyncContext.Provider value={{ status, canWrite: status === 'live', outdated: false }}>
        <GameHub gameId="g1" tab="kith" />
      </SyncContext.Provider>
    )
    kithSide = { campaignId: 'hollow', table: HOLLOW }
    answer(answers({}))
    const view = render(as('offline'))
    await act(async () => undefined)
    expect(kithReads).toBe(0)
    for (const status of ['live', 'offline', 'live'] as const) {
      view.rerender(as(status))
      await waitFor(() => kithCard())
      if (status === 'offline') expect(kithReads).toBe(1)
    }
    await waitFor(() => expect(kithReads).toBe(2))
  })

  test('a page left open reads its Kith section again as the reader comes back, and keeps it while Kith.town is away', async () => {
    await renderKith({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    await waitFor(() => kithCard())
    const comeBack = () =>
      act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    kithSide = { campaignId: 'hollow', table: { ...HOLLOW, name: 'The Hollow, Renamed' } }
    await comeBack()
    await waitFor(() => expect(kithCard().campaign?.name).toBe('The Hollow, Renamed'))

    kithSide = { campaignId: 'hollow', table: null, why: 'away' }
    kithReads = 0
    await comeBack()
    await waitFor(() => expect(kithReads).toBe(1))
    expect(kithCard().campaign?.name).toBe('The Hollow, Renamed')

    // Refused, it goes: this player has no seat there any more.
    kithSide = { campaignId: 'hollow', table: null }
    await comeBack()
    await waitFor(() => expect(document.querySelector('st-campaign-card')).toBeNull())
  })

  test('a Campaign renamed reads its Kith section again, for the name it has there', async () => {
    kithSide = { campaignId: 'hollow', table: HOLLOW }
    answer(answers({}))
    const view = await act(async () => render(<GameHub gameId="g1" tab="kith" />))
    await waitFor(() => kithCard())
    kithSide = { campaignId: 'hollow', table: { ...HOLLOW, name: 'The Hollow, Renamed' } }
    kithReads = 0
    answer(answers({ 'games.get': { ...GAME, name: 'The Hollow, Renamed' } }))
    await act(async () => view.rerender(<GameHub gameId="g1" tab="kith" />))
    await waitFor(() => expect(kithCard().campaign?.name).toBe('The Hollow, Renamed'))
    expect(kithReads).toBe(1)
  })

  test('a read of Kith.town that failed is made again as the reader comes back', async () => {
    await renderKith({ 'kith.table': new Error('503') })
    await waitFor(() => expect(screen.getByText(/Kith\.town is down/)).toBeTruthy())
    kithSide = { campaignId: 'hollow', table: HOLLOW }
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => kithCard())
  })

  test('a Campaign taken off Kith.town before says so', async () => {
    await renderKith({
      'games.get': { ...GAME, mediator: true, tableRunner: true },
      'kith.table': { campaignId: null, table: null, off: true }
    })
    expect(await screen.findByText('This Campaign isn’t on Kith.town.')).toBeTruthy()
  })

  test("a linked Campaign shows the kit's Kith section: next session, answers, latest recap", async () => {
    await renderKith({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    await waitFor(() => kithCard())
    const card = kithCard()
    expect(card.variant).toBe('member')
    expect(card.campaign).toMatchObject({
      name: 'The Hollow Crown',
      url: 'https://kith.town/table/campaign/hollow',
      role: 'player',
      tally: { in: 2, maybe: 1, out: 0 },
      answer: 'in',
      recap: { session: 1, text: 'We salvaged the crawler.' }
    })
    expect(heading('Kith.town')).toBeTruthy()
  })

  test('an answer picked in the Kith section goes to Kith through the Campaign', async () => {
    await renderKith({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    await waitFor(() => kithCard())
    await act(async () => {
      kithCard().dispatchEvent(
        new CustomEvent('st-answer', { detail: { answer: 'out' }, bubbles: true, composed: true })
      )
    })
    expect(mutations).toContainEqual({
      name: 'kith.answer',
      args: { gameId: 'g1', sessionId: 's-3', intent: 'out' }
    })
  })

  test('an answer changed while the first is still being saved is sent after it, and shown at once', async () => {
    await renderKith({ 'kith.table': { campaignId: 'hollow', table: HOLLOW } })
    await waitFor(() => kithCard())
    const before = mutations.length
    const pick = (answer: string) =>
      kithCard().dispatchEvent(
        new CustomEvent('st-answer', { detail: { answer }, bubbles: true, composed: true })
      )
    act(() => {
      pick('out')
      pick('in')
      pick('maybe')
    })
    expect(kithCard().campaign).toMatchObject({ answer: 'maybe' })
    await waitFor(() =>
      expect(
        mutations.slice(before).map(({ args }) => (args as { intent?: string }).intent)
      ).toEqual(['out', 'maybe'])
    )
  })

  test('a Campaign just made asks once more, by when Kith.town has set it up', async () => {
    jest.useFakeTimers()
    try {
      await renderKith({ 'kith.table': { campaignId: null, table: null, why: 'setup' } })
      expect(screen.getByText(/isn’t on Kith.town/)).toBeTruthy()
      kithSide = { campaignId: 'hollow', table: HOLLOW }
      await act(async () => {
        jest.advanceTimersByTime(10_000)
      })
      expect(document.querySelector('st-campaign-card')).not.toBeNull()
      expect(screen.queryByText(/isn’t on Kith.town/)).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  test.each([
    [{ campaignId: null, why: 'setup' }, /isn’t on Kith.town/],
    [{ campaignId: 'hollow', why: 'away' }, /Kith\.town is down/],
    [{ campaignId: 'hollow', why: 'unseated' }, /may not have a seat on Kith\.town/]
  ])(
    'a Campaign with no Kith.town campaign to show says why, and plays on: %o',
    async (side, words) => {
      await renderKith({ 'kith.table': { ...side, table: null } as never })
      expect(screen.getByText(words)).toBeTruthy()
      expect(document.querySelector('st-campaign-card')).toBeNull()
    }
  )
})

describe('the tabs in the header (the Kith Framework family’s campaign layout)', () => {
  test('Overview, Party, the Mediator’s Prep, Wiki, Safety and Kith.town, the open one marked, each its own address', async () => {
    await renderHub({ 'games.get': { ...GAME, mediator: true } }, 'party')
    expect(
      screen.getByRole('navigation', { name: 'This Campaign' }).closest('.su-chapter-band')
    ).toBeNull()
    const row = within(screen.getByRole('navigation', { name: 'This Campaign' }))
    const links = row.getAllByRole('link')
    expect(links.map(link => link.textContent)).toEqual([
      'Overview',
      'Party',
      'Prep',
      'Wiki',
      'Safety',
      'Kith.town'
    ])
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/campaigns/g1?tab=overview',
      '/campaigns/g1?tab=party',
      '/campaigns/g1?tab=prep',
      '/campaigns/g1?tab=wiki',
      '/campaigns/g1?tab=safety',
      '/campaigns/g1?tab=kith'
    ])
    expect(links.map(link => link.getAttribute('aria-current'))).toEqual([
      null,
      'page',
      null,
      null,
      null,
      null
    ])
  })

  test('the Mediator’s invite stands beside every tab', async () => {
    for (const tab of ['overview', 'prep'] as const) {
      await renderHub({ 'games.get': { ...GAME, mediator: true } }, tab)
      expect(within(theRail()).getByRole('button', { name: 'Invite' })).toBeTruthy()
      cleanup()
    }
  })

  test('who runs the Campaign is said under its name; a session left running is not', async () => {
    answer(
      answers({
        'games.members': [
          { userId: 'u1', displayName: 'Ash', mediator: false },
          { userId: 'u2', displayName: 'Beefcake', mediator: true }
        ],
        'session.state': { live: true, startedAt: 1 }
      })
    )
    await act(async () => {
      render(
        <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
          <GameHub gameId="g1" />
        </SyncContext.Provider>
      )
    })
    const facts = theRail().querySelector('dl')?.textContent
    expect(facts).toContain('MediatorBeefcake')
    expect(facts).not.toContain('session')
  })
})
