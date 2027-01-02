import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createElement } from 'react'

/**
 * `SheetView` — the one way to view an entity, connected.
 *
 * The user-facing promises this pins:
 *
 *  - a crewmate's pilot shows its CURRENT assignments — the mech flying it and
 *    the crawler it crews — read from the Game's live listing, not a frozen
 *    single-entity copy that could show neither;
 *  - your own sheet opens in Read with Edit one press away, a
 *    crewmate's read-only with no edit controls and no Edit, at one address;
 *  - your crawler's crew lists crewmates' pilots this browser does not cache,
 *    as read-only rows that link to their live view;
 *  - a Convex row id — what the Discord bot's sheet links carry, and what
 *    redirected crew-view links arrive with — is replaced by the canonical
 *    app id.
 *
 * Queries are answered by name (`serverMock.ts`): `entities:locate`,
 * `games.listing` and `games:get`.
 */

import { makeUnitLot } from 'game-domain/schemas/cargoLot'
import {
  crawlerFixture,
  FIXTURE_NOW,
  mechFixture,
  pilotFixture
} from '../../../components/__tests__/fixtures'
import { openMenu } from '../../../components/__tests__/openMenu'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { closeRooms, serve } from '../../../replica/__tests__/fakeRooms'
import type { SheetTab } from '../sheetTab.model'
import { atTab } from './sheetTabs'

/** Every `router.navigate` the view made. */
const navigations: unknown[] = []

// Module scope, before the imports below (see `serverMock.ts`). The router is
// replaced with one whose `navigate` records, so the canonical-id redirect can
// be observed without mounting a RouterProvider.
/** Every Games write the view made, by name, with its args. */
const calls: { name: string; args: unknown }[] = []

/** Who is out, as `absences.read` answers. */
let absences: { out: string[]; byHand: boolean } = { out: [], byHand: false }

const serverMocks = await installServerMocks({
  call: (name, args) => {
    if (name === 'absences.read') return absences
    calls.push({ name, args })
    if (name !== 'absences.mark') return undefined
    const { userId, out } = args as { userId: string; out: boolean }
    absences = { ...absences, out: out ? [userId] : [] }
    return absences
  },
  also: {
    '@tanstack/react-router': () => ({
      Link: ({
        children,
        to,
        resetScroll: _,
        search: __,
        ...rest
      }: {
        children: ReactNode
        to: string
        resetScroll?: boolean
        search?: unknown
      }) => createElement('a', { href: to, ...rest }, children),
      useNavigate: () => async (opts: unknown) => {
        navigations.push(opts)
      },
      useRouter: () => ({
        navigate: async (opts: unknown) => {
          navigations.push(opts)
        },
        options: { parseSearch: (query: string) => ({ query }) }
      })
    })
  }
})

const { SheetView } = await import('../SheetView')
const { SyncContext } = await import('../../../replica/syncContext')
const { hydrateStores } = await import('../../../components/__tests__/hydrateStores')
const { useUnits } = await import('../../../replica/units')
const { serve: serveUnits } = await import('../../../replica/replica')
const { useSheetModeStore } = await import('../sheetMode.model')

afterAll(() => {
  useSheetModeStore.setState({ editing: false })
  serverMocks.restore()
})

beforeEach(async () => {
  await hydrateStores()
  serve(GAME, { members: MEMBERS })
  navigations.length = 0
  calls.length = 0
  absences = { out: [], byHand: false }
  useSheetModeStore.setState({ editing: false })
})

afterEach(() => {
  cleanup()
  closeRooms()
  useUnits.setState({ pilots: [], mechs: [], crawlers: [], softLinks: [] })
})

const CONNECTED = {
  status: 'live' as const,
  canWrite: true,
  outdated: false
}

const GAME = 'g1'

const MY_PILOT = pilotFixture({ id: 'p-mine', name: 'Roach-Boy', gameId: GAME })
const THEIR_PILOT = pilotFixture({ id: 'p-theirs', name: 'Ash Vey', gameId: GAME })
const THEIR_MECH = mechFixture({ id: 'm-theirs', name: 'Iron Mongrel', gameId: GAME })
const CRAWLER = crawlerFixture({ id: 'c-home', name: '#430 Tenacity', gameId: GAME })

function link(type: 'mech-to-pilot' | 'pilot-to-crawler', from: string, to: string) {
  const [fromType, toType] = type === 'mech-to-pilot' ? ['mech', 'pilot'] : ['pilot', 'crawler']
  return {
    from: { type: fromType as 'mech' | 'pilot', id: from },
    to: { type: toType as 'pilot' | 'crawler', id: to },
    type
  }
}

/** The Game, as its room serves it: the crewmate's pilot flies their mech and crews the crawler. */
function listing(over: Record<string, unknown> = {}) {
  return {
    pilots: [
      { _id: 'row-mine', appId: MY_PILOT.id, ownerId: 'u-me', body: MY_PILOT },
      { _id: 'row-theirs', appId: THEIR_PILOT.id, ownerId: 'u-them', body: THEIR_PILOT }
    ],
    mechs: [{ _id: 'row-mech', appId: THEIR_MECH.id, ownerId: 'u-them', body: THEIR_MECH }],
    crawlers: [{ _id: 'row-crawler', appId: CRAWLER.id, body: CRAWLER }],
    npcs: [],
    softLinks: [
      link('mech-to-pilot', THEIR_MECH.id, THEIR_PILOT.id),
      link('pilot-to-crawler', THEIR_PILOT.id, CRAWLER.id)
    ],
    primaryCrawlerId: 'row-crawler',
    ...over
  }
}

/** The viewer, as `account.me` serves it. */
const ME = { _id: 'u-me' }

/** The Game's members, as its socket serves them (`games.members`): whose each unit is. */
const MEMBERS = [
  { userId: 'u-me', displayName: 'Jrvs', mediator: true, joinedAt: 0 },
  { userId: 'u-them', displayName: 'Mara', mediator: false, joinedAt: 0 }
]

/** The Game as `games.get` serves it; `tableRunner` is who keeps its crawler. */
function runsTable(tableRunner: boolean) {
  return { _id: GAME, name: 'Tenacity', mediator: tableRunner, tableRunner }
}

async function view(kind: 'pilot' | 'mech' | 'crawler', id: string, tab: SheetTab | '' = '') {
  atTab(tab)
  await act(async () => {
    render(
      <SyncContext.Provider value={CONNECTED}>
        <SheetView kind={kind} id={id} />
      </SyncContext.Provider>
    )
  })
}

describe("a crewmate's sheet", () => {
  test('shows its mech and crawler, read live from the Campaign', async () => {
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    // The assignments the frozen crew view could never show, each a tab.
    await view('pilot', THEIR_PILOT.id)
    const pages = within(screen.getByRole('navigation', { name: 'Sheet pages' }))
    expect(pages.getByRole('link', { name: 'Mech' })).toBeTruthy()
    expect(pages.getByRole('link', { name: 'Crawler' })).toBeTruthy()
    expect(pages.queryByRole('link', { name: 'Related units' })).toBeNull()
  })

  test('is read-only: the banner says why, and no edit control renders', async () => {
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', THEIR_PILOT.id)

    expect(screen.getByRole('note', { name: 'Read-only crew sheet' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Share this pilot$/ })).toBeNull()
    // Only ever read: no Read | Edit on a sheet that is not yours.
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    // No unassign on a sheet that is not yours.
    expect(screen.queryByRole('button', { name: /^Iron Mongrel actions$/ })).toBeNull()
    // Nothing was cached: reading is not owning.
    expect(useUnits.getState().get('pilot', THEIR_PILOT.id)).toBeNull()
  })

  test('a local copy the server says is not yours opens read-only too', async () => {
    // A copy can outlive its ownership — offered to the crew, released by a
    // sweep. "Held here" is not "yours".
    useUnits.setState({ pilots: [THEIR_PILOT] })
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', THEIR_PILOT.id)

    expect(screen.getByRole('note', { name: 'Read-only crew sheet' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Share this pilot$/ })).toBeNull()
  })
})

describe('a player’s sheet, for its Mediator', () => {
  const answers = {
    'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false, gmEdit: true },
    'games.get': runsTable(true),
    'games.listing': listing(),
    'account.me': ME
  }
  const press = (name: string) =>
    act(async () => {
      fireEvent.click(screen.getByRole('button', { name }))
    })

  test('is read until Mediator edit, then its fields open, and what is the player’s stays shut', async () => {
    useUnits.setState({ pilots: [THEIR_PILOT] })
    setQueryAnswers(answers)
    await view('pilot', THEIR_PILOT.id)
    expect(screen.getByRole('note', { name: 'Read-only crew sheet' })).toBeTruthy()
    const shut = screen.queryAllByRole('textbox').length

    await press('Mediator edit')
    expect(screen.getByRole('note', { name: 'Mediator edit' })).toBeTruthy()
    expect(screen.queryAllByRole('textbox').length).toBeGreaterThan(shut)
    for (const name of [/^Share this pilot$/, 'Edit', 'Roll', /^Unassign/])
      expect(screen.queryByRole('button', { name })).toBeNull()
    await press('Done')
    expect(screen.getByRole('note', { name: 'Read-only crew sheet' })).toBeTruthy()

    await press('Mediator edit')
    await press('More actions')
    expect(screen.getByText('Change Log')).toBeTruthy()
    for (const theirs of [/^Delete/, /^Make a copy/, /^Move to/])
      expect(screen.queryByText(theirs)).toBeNull()
  })

  test('rolls for a player who is out, and says so; not for one who isn’t', async () => {
    useUnits.setState({ pilots: [THEIR_PILOT] })
    setQueryAnswers(answers)
    absences = { out: ['u-someone-else'], byHand: false }
    await view('pilot', THEIR_PILOT.id)
    // Kith.town says who is out there: no mark here.
    expect(screen.queryByRole('button', { name: 'Out today' })).toBeNull()
    await press('Mediator edit')
    expect(screen.queryByRole('button', { name: 'Roll' })).toBeNull()
    cleanup()

    absences = { out: ['u-them'], byHand: false }
    await view('pilot', THEIR_PILOT.id)
    expect(screen.queryByRole('button', { name: 'Roll' })).toBeNull()
    await press('Mediator edit')
    expect(screen.getByRole('note', { name: 'Mediator edit' }).textContent).toContain(
      'you can roll for them'
    )
    expect(screen.getByRole('button', { name: 'Roll' })).toBeTruthy()
  })

  test('has Out today in a Campaign that isn’t on Kith.town', async () => {
    useUnits.setState({ pilots: [THEIR_PILOT] })
    setQueryAnswers(answers)
    absences = { out: [], byHand: true }
    await view('pilot', THEIR_PILOT.id)
    await press('Mediator edit')
    const body = screen.getByRole('region', { name: /Pilot details$/ })
    const pressed = () =>
      screen.getByRole('button', { name: 'Out today' }).getAttribute('aria-pressed')
    expect(pressed()).toBe('false')
    await press('Out today')
    expect(pressed()).toBe('true')
    expect(screen.getByRole('button', { name: 'Roll' })).toBeTruthy()
    await press('Out today')
    expect(screen.queryByRole('button', { name: 'Roll' })).toBeNull()
    // The sheet stays as it was, with whatever is half typed on it.
    expect(body.isConnected).toBe(true)
    expect(calls).toEqual(
      [true, false].map(out => ({
        name: 'absences.mark',
        args: { gameId: GAME, userId: 'u-them', out }
      }))
    )
  })

  test('is never taken for theirs while the server has not answered', async () => {
    serveUnits(
      'game:g1',
      [],
      [{ table: 'pilot', row: THEIR_PILOT, version: 1, headSeq: 1, owner: 'u-them' }]
    )
    setQueryAnswers({ ...answers, 'entities.locate': undefined })
    await view('pilot', THEIR_PILOT.id)
    expect(screen.queryByRole('button', { name: /^Share this pilot$/ })).toBeNull()
    expect(screen.queryByText(THEIR_PILOT.name)).toBeNull()
  })

  test('is its player’s to open offline, before the page hears who they are', async () => {
    serveUnits(
      'game:g1',
      [],
      [{ table: 'pilot', row: THEIR_PILOT, version: 1, headSeq: 1, owner: 'u-them' }]
    )
    setQueryAnswers({ 'account.me': null })
    atTab('')
    await act(async () => {
      render(
        <SyncContext.Provider value={{ ...CONNECTED, status: 'offline', canWrite: false }}>
          <SheetView kind="pilot" id={THEIR_PILOT.id} />
        </SyncContext.Provider>
      )
    })
    expect(screen.getAllByText(THEIR_PILOT.name).length).toBeGreaterThan(0)
  })

  test('has no way in before this browser holds it', async () => {
    setQueryAnswers(answers)
    await view('pilot', THEIR_PILOT.id)
    expect(screen.queryByRole('button', { name: 'Mediator edit' })).toBeNull()
  })
})

describe('an unassigned pre-gen’s sheet (r6 C8)', () => {
  test('its banner carries Assign to me, which assigns at once', async () => {
    const PRE_GEN = pilotFixture({ id: 'p-free', name: 'Pickle', gameId: GAME })
    setQueryAnswers({
      'entities.locate': { id: PRE_GEN.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing({
        pilots: [{ _id: 'row-free', appId: PRE_GEN.id, ownerId: null, body: PRE_GEN }]
      }),
      'account.me': ME
    })
    await view('pilot', PRE_GEN.id)
    const banner = screen.getByRole('note', { name: 'Read-only crew sheet' })
    const take = within(banner).getByRole('button', { name: 'Assign to me: Pickle' })
    expect(take.textContent).toBe('Assign to me')
    await act(async () => {
      fireEvent.click(take)
    })
    expect(calls).toEqual([
      { name: 'ownership.assign', args: { gameId: GAME, entityId: 'row-free' } }
    ])
  })

  test("a crewmate's sheet offers no Assign to me", async () => {
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', THEIR_PILOT.id)
    expect(screen.queryByRole('button', { name: /^Assign to me/ })).toBeNull()
  })
})

describe('your own sheet', () => {
  test('opens in Read from the local store, with Edit one press away', async () => {
    useUnits.setState({ pilots: [MY_PILOT] })
    setQueryAnswers({
      'entities.locate': { id: MY_PILOT.id, gameId: GAME, mayEdit: true },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', MY_PILOT.id)

    expect(screen.queryByRole('note', { name: 'Read-only crew sheet' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Share this pilot$/ })).toBeTruthy()
    // Print reads: no pencil until Edit is pressed.
    expect(screen.queryByRole('button', { name: /^Manage abilities$/i })).toBeNull()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    })
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Manage abilities$/i })).toBeTruthy()
    // The choice holds for the visit, from this sheet to the next.
    expect(useSheetModeStore.getState().editing).toBe(true)
  })

  test("shows the crewmate's mech flying it — but leaves its unassign to them", async () => {
    useUnits.setState({
      pilots: [MY_PILOT],
      // The wiring feed holds every link in your Games.
      softLinks: [
        {
          id: 'l3',
          type: 'mech-to-pilot',
          from: { type: 'mech', id: THEIR_MECH.id },
          to: { type: 'pilot', id: MY_PILOT.id },
          createdAt: FIXTURE_NOW
        }
      ]
    })
    setQueryAnswers({
      'entities.locate': { id: MY_PILOT.id, gameId: GAME, mayEdit: true },
      'games.get': runsTable(false),
      'games.listing': listing({ softLinks: [] }),
      'account.me': ME
    })
    useSheetModeStore.setState({ editing: true })
    await view('pilot', MY_PILOT.id)

    expect(screen.getByRole('link', { name: /Iron Mongrel$/ })).toBeTruthy()
    // Its ⋯, at the Sheet's foot in Edit, changes your pilot's Mech; the link itself is undrawn
    // from the mech, which is not yours, so it offers no Unassign.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Iron Mongrel actions$/ }))
    })
    const acts = within(openMenu())
      .getAllByRole('menuitem')
      .map(item => item.textContent)
    expect(acts).toEqual(['Change Mech'])
  })

  test("the Mediator's crawler lists crewmates' pilots as read-only rows to their live view", async () => {
    useSheetModeStore.setState({ editing: true })
    useUnits.setState({
      crawlers: [CRAWLER],
      pilots: [MY_PILOT],
      softLinks: [
        {
          id: 'l2',
          type: 'pilot-to-crawler',
          from: { type: 'pilot', id: THEIR_PILOT.id },
          to: { type: 'crawler', id: CRAWLER.id },
          createdAt: FIXTURE_NOW
        },
        {
          id: 'l4',
          type: 'pilot-to-crawler',
          from: { type: 'pilot', id: MY_PILOT.id },
          to: { type: 'crawler', id: CRAWLER.id },
          createdAt: FIXTURE_NOW
        },
        {
          id: 'l5',
          type: 'mech-to-crawler',
          from: { type: 'mech', id: THEIR_MECH.id },
          to: { type: 'crawler', id: CRAWLER.id },
          createdAt: FIXTURE_NOW
        }
      ]
    })
    setQueryAnswers({
      'entities.locate': { id: CRAWLER.id, gameId: GAME, mayEdit: true },
      'games.get': runsTable(true),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('crawler', CRAWLER.id, 'related')

    // Editable — this viewer runs the table, so the crawler is theirs (ADR-038 §5).
    expect(screen.getByRole('button', { name: /^Share this crawler$/ })).toBeTruthy()
    // The crewmate this browser does not cache is on the crew list…
    expect(screen.getByRole('link', { name: /Ash Vey$/ }).getAttribute('href')).toBe(
      '/pilots/p-theirs'
    )
    // …read-only: their crew link is theirs to undraw.
    expect(screen.queryByRole('button', { name: /^Ash Vey actions$/ })).toBeNull()
    // Your own pilot keeps its unlink (in its ⋯, R62).
    expect(screen.getByRole('button', { name: /^Roach-Boy actions$/ })).toBeTruthy()
    // A crewmate's mech docked here is in the bay too — and theirs to undock.
    expect(screen.getByRole('link', { name: /Iron Mongrel$/ }).getAttribute('href')).toBe(
      '/mechs/m-theirs'
    )
    expect(screen.queryByRole('button', { name: /^Iron Mongrel actions$/ })).toBeNull()
    // Each wears whose it is on its head: MINE, or the crewmate's name.
    const ownerOf = (name: string) =>
      [...document.querySelectorAll('[data-assigned-unit]')]
        .find(unit => unit.querySelector('.su-entity-mini__name')?.textContent?.startsWith(name))
        ?.querySelector('.su-entity-mini__pill')?.textContent ?? ''
    expect(ownerOf('Roach-Boy')).toContain('Mine')
    expect(ownerOf('Ash Vey')).toContain('Mara')
    expect(ownerOf('Iron Mongrel')).toContain('Mara')
  })
})

describe("a player's view of the Campaign's crawler", () => {
  test('is read-only even when this browser holds it, and says whose it is', async () => {
    // The wiring feed holds every crawler in your Games, so a player holds it.
    useUnits.setState({ crawlers: [CRAWLER], pilots: [MY_PILOT] })
    setQueryAnswers({
      'entities.locate': { id: CRAWLER.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('crawler', CRAWLER.id)

    expect(screen.getByRole('note', { name: 'Read-only crew sheet' }).textContent).toContain(
      'Only the Mediator can change it.'
    )
    expect(screen.queryByRole('button', { name: /^Share this crawler$/ })).toBeNull()
  })
})

describe("your own mech's hold, against the Campaign's crawler", () => {
  const MY_MECH = mechFixture({
    id: 'm-mine',
    name: 'Rust Bucket',
    chassisRef: 'scrapper',
    gameId: GAME,
    cargoLots: [makeUnitLot('Sealed Crate')]
  })

  async function viewMyMech(tableRunner: boolean) {
    // Stowing is a write: the sheet is in Edit.
    useSheetModeStore.setState({ editing: true })
    // The wiring feed holds the crawler and the link docking your mech in it.
    useUnits.setState({
      mechs: [MY_MECH],
      crawlers: [CRAWLER],
      softLinks: [
        {
          id: 'l6',
          type: 'mech-to-crawler',
          from: { type: 'mech', id: MY_MECH.id },
          to: { type: 'crawler', id: CRAWLER.id },
          createdAt: FIXTURE_NOW
        }
      ]
    })
    setQueryAnswers({
      'entities.locate': { id: MY_MECH.id, gameId: GAME, mayEdit: true },
      'games.listing': listing(),
      'account.me': ME,
      'games.get': runsTable(tableRunner)
    })
    await view('mech', MY_MECH.id, 'cargo')
    return screen.getByRole('button', { name: /^Stow Sealed Crate$/ }) as HTMLButtonElement
  }

  test('a player cannot stow into it, and is told the Mediator keeps it', async () => {
    const stow = await viewMyMech(false)
    expect(stow.disabled).toBe(true)
    expect(stow.getAttribute('title')).toMatch(/Only the Mediator can change the crawler\./)
  })

  test('whoever runs the table can', async () => {
    const stow = await viewMyMech(true)
    expect(stow.disabled).toBe(false)
  })
})

describe('the tab title', () => {
  test('names your entity and follows a rename; a pilot in a Campaign is titled with the Campaign (glossary §9)', async () => {
    useUnits.setState({ pilots: [MY_PILOT] })
    setQueryAnswers({
      'entities.locate': { id: MY_PILOT.id, gameId: GAME, mayEdit: true },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', MY_PILOT.id)
    expect(document.title).toBe('Roach-Boy · Tenacity · SalvageUnion.io')

    await act(async () => {
      useUnits.setState({ pilots: [{ ...MY_PILOT, callsign: 'Roach-Man' }] })
    })
    // By its callsign, as everywhere a pilot is named (r8 F1).
    expect(document.title).toBe('Roach-Man · Tenacity · SalvageUnion.io')
  })

  test('a pilot in no Campaign is the Builder’s', async () => {
    useUnits.setState({ pilots: [{ ...MY_PILOT, gameId: null }] })
    setQueryAnswers({
      'entities.locate': { id: MY_PILOT.id, gameId: null, mayEdit: true },
      'games.listMine': [],
      'account.me': ME
    })
    await view('pilot', MY_PILOT.id)
    expect(document.title).toBe('Roach-Boy · Builder · SalvageUnion.io')
    expect(document.querySelector('st-next-step')).not.toBeNull()
  })

  test("a crewmate's sheet, not held here, keeps the generic title", async () => {
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', THEIR_PILOT.id)
    expect(document.title).toBe('Sheet · Tenacity · SalvageUnion.io')
  })
})

describe('addresses', () => {
  test("a row id (the bot's sheet links, redirected crew-view links) is replaced by the canonical app id", async () => {
    setQueryAnswers({
      'entities.locate': { id: THEIR_PILOT.id, gameId: GAME, mayEdit: false },
      'games.get': runsTable(false),
      'games.listing': listing(),
      'account.me': ME
    })
    await view('pilot', 'row-theirs')

    expect(navigations).toEqual([{ to: `/pilots/${THEIR_PILOT.id}`, replace: true }])
  })

  test('something you cannot see is simply not found', async () => {
    setQueryAnswers({ 'entities.locate': null, 'account.me': null })
    await view('pilot', 'stranger')

    expect(screen.getByText(/pilot not found/i)).toBeTruthy()
  })
})
