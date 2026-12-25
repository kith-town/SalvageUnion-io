import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * The Games hub (`/campaigns/`, ADR-066): + New Game and Join with a link on its
 * band; Your Games, each opening the Game's page with your role and its
 * channel as chips and its crew by name. Nothing that builds.
 * Signed out, sign in.
 *
 * Queries are answered by name (`serverMock.ts`): `games.listMine` and
 * `channelBindings.mine`, then
 * `games.listing` and `crew.vitals` once per Game. Without a router,
 * so links are anchors.
 */

import { FIXTURE_NOW, mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import {
  installServerMocks,
  queryCalls,
  setQueryAnswers
} from '../../components/__tests__/serverMock'
import { closeRooms, serveReads } from '../../replica/__tests__/fakeRooms'
import type { SyncStatus } from '../../replica/sync'

const serverMocks = await installServerMocks({
  // Linked to Kith.town long ago, with nothing there to pick: New Campaign opens at once.
  call: name => (name === 'kith.start' ? { linked: true, away: false, tables: [] } : undefined)
})

const { PlayLanding } = await import('../PlayLanding')
const { SyncContext } = await import('../../replica/syncContext')
const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
const { useUnits } = await import('../../replica/units')
const { resetSync } = await import('../../replica/sync')

const SUMMARY = { templateOrigin: undefined, tableRunner: false }
const TENACITY = {
  ...SUMMARY,
  _id: 'land-g1',
  name: 'Tenacity',
  mediator: false,
  memberCount: 3,
  pilotCount: 2,
  mechCount: 1,
  crawlerName: null
}
const WASTES = {
  ...SUMMARY,
  _id: 'land-g2',
  name: 'Wastes',
  mediator: true,
  memberCount: 4,
  pilotCount: 3,
  mechCount: 2,
  crawlerName: 'Rover'
}

/** No channel bound anywhere, and no crew: what most tests need answered. */
const QUIET = {
  'games.memberships': [],
  'channelBindings.mine': { personal: null, games: [] },
  'games.listing': {
    pilots: [],
    mechs: [],
    crawlers: [],
    softLinks: [],
    primaryCrawlerId: null
  },
  'crew.vitals': { viewerId: 'u-me', pilots: [], mechs: [] },
  'session.state': { live: false, startedAt: null },
  'changeLog.events': [],
  'ops.pending': []
}

beforeAll(async () => {
  await hydrateStores()
  resetSync()
  const store = useUnits.getState()
  // Rook goes by a callsign: a door says it, a list says it first.
  await store.adopt(
    'pilot',
    pilotFixture({ id: 'land-rook', name: 'Rook', callsign: 'CASTLE', gameId: 'land-g1' })
  )
  // The Mediator of Wastes plays a pilot there too.
  await store.adopt('pilot', pilotFixture({ id: 'land-vane', name: 'Vane', gameId: 'land-g2' }))
  await store.adopt('pilot', pilotFixture({ id: 'land-wren', name: 'Wren', gameId: null }))
  await store.adopt('pilot', pilotFixture({ id: 'land-kes', name: 'Kestrel', gameId: null }))
  await store.adopt('mech', mechFixture({ id: 'land-mech', name: 'Scrapper', gameId: null }))
  await store.adopt('softLink', {
    id: 'land-link',
    type: 'mech-to-pilot',
    from: { type: 'mech', id: 'land-mech' },
    to: { type: 'pilot', id: 'land-wren' },
    createdAt: FIXTURE_NOW
  })
})

afterAll(async () => {
  const store = useUnits.getState()
  await store.forget('softLink', 'land-link')
  await store.forget('mech', 'land-mech')
  await store.forget('pilot', 'land-rook')
  await store.forget('pilot', 'land-wren')
  await store.forget('pilot', 'land-kes')
  serverMocks.restore()
})

async function renderAs(status: SyncStatus) {
  const page = (at: SyncStatus) => (
    <SyncContext.Provider value={{ status: at, canWrite: at === 'live', outdated: false }}>
      <PlayLanding />
    </SyncContext.Provider>
  )
  const view = await act(async () => render(page(status)))
  return { to: (at: SyncStatus) => act(async () => view.rerender(page(at))) }
}

const section = (name: string) => within(screen.getByRole('region', { name }))
const card = (name: string) => {
  const item = screen.getByRole('heading', { name }).closest<HTMLElement>('[role="article"]')
  if (!item) throw new Error(`no Campaign card for ${name}`)
  return within(item)
}

describe('the Play landing', () => {
  test('says how many Campaigns are hidden with their Kith.town campaign, and where to bring them back', async () => {
    answerReads({
      'games.listMine': [],

      ...QUIET,
      'games.memberships': [
        { gameId: 'land-g1', mediator: true, hidden: true },
        { gameId: 'land-g2', mediator: false, hidden: true },
        { gameId: 'land-g3', mediator: true, hidden: false }
      ]
    })
    await renderAs('live')
    expect(screen.getByRole('status').textContent).toContain('1 Campaign is hidden')
    expect(screen.getByRole('link', { name: 'Sign in to Kith.town' }).getAttribute('href')).toBe(
      'https://kith.town/sign-in/'
    )
  })

  test('signed out, it is the Campaigns’ front door: the pitch with its sign-in, no premade crew, and nothing asked of the server', async () => {
    answerReads({})
    await renderAs('signedOut')
    expect(screen.getByText('Keep your crew together between sessions.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'In a Campaign' })).toBeTruthy()
    expect(screen.queryByText('Bonesaw')).toBeNull()
    expect(queryCalls()).toHaveLength(0)
  })

  test('Your Campaigns: each a card whose name opens its page, and your part in it; no door to a game screen', async () => {
    answerReads({
      'games.listMine': [TENACITY, WASTES],

      ...QUIET
    })
    await renderAs('live')
    const tenacity = card('Tenacity')
    expect(tenacity.getByRole('link', { name: 'Tenacity' }).getAttribute('href')).toBe(
      '/campaigns/land-g1'
    )
    expect(tenacity.getByText('You play CASTLE.')).toBeTruthy()

    const wastes = card('Wastes')
    expect(wastes.getByText('You are the Mediator.')).toBeTruthy()
    // Whatever is saved of a Downtime or a session, nothing on the page opens a game screen.
    const doors = screen.getAllByRole('link').map(link => link.getAttribute('href') ?? '')
    expect(doors.filter(href => /\/(play|mediate)$/.test(href))).toEqual([])
  })

  // MD-03: "Join with a link" and "NPCs & Encounters" in Play's sub-nav went to
  // ids no element had, signed in or out.
  test('every in-page link of Play’s sub-nav has its target, signed out and signed in', async () => {
    const { areaAnchors } = await import('../../components/unionBar/areaNav.model')
    const anchors = areaAnchors('play')
    expect(anchors).toEqual(['join', 'mediators-kit'])
    answerReads({})
    await renderAs('signedOut')
    for (const id of anchors) expect(document.getElementById(id)).not.toBeNull()
    cleanup()
    answerReads({ 'games.listMine': [], ...QUIET })
    await renderAs('live')
    for (const id of anchors) expect(document.getElementById(id)).not.toBeNull()
  })

  test('signed out, the sub-nav’s "Join with a link" explains before it leaves, and its Sign in comes back to the Join dialog (r3 E3, r5 B20)', async () => {
    answerReads({})
    serverMocks.signIns.length = 0
    await renderAs('signedOut')
    const nav = document.createElement('a')
    nav.href = '/build/games/#join'
    document.body.append(nav)
    try {
      const press = new MouseEvent('click', { bubbles: true, cancelable: true })
      await act(async () => {
        nav.dispatchEvent(press)
      })
      expect(press.defaultPrevented).toBe(true)
      // Nothing leaves the site on the press: a panel says what comes first.
      expect(serverMocks.signIns).toEqual([])
      const panel = within(screen.getByRole('dialog', { name: 'Join with a link' }))
      expect(
        panel.getByText(/Open your invite link to join\. You’ll need to sign in\./)
      ).toBeTruthy()
      expect(panel.getByText(/You’ll need to sign in/)).toBeTruthy()
      fireEvent.click(panel.getByRole('button', { name: 'Sign in' }))
      expect(serverMocks.signIns).toEqual([['/campaigns/#join']])
    } finally {
      nav.remove()
    }
  })

  test('arriving on #join opens Join a Campaign', async () => {
    window.location.hash = '#join'
    try {
      answerReads({ 'games.listMine': [], ...QUIET })
      await renderAs('live')
      expect(screen.getByRole('dialog', { name: 'Join a Campaign' })).toBeTruthy()
    } finally {
      window.location.hash = ''
    }
  })

  // MD3-04: a paste on arrival lands in the dialog's only field.
  test('Join a Campaign opens with the cursor in Campaign link', async () => {
    const frame = spyOn(globalThis, 'requestAnimationFrame').mockImplementation(run => {
      run(0)
      return 0
    })
    window.location.hash = '#join'
    try {
      answerReads({ 'games.listMine': [], ...QUIET })
      await renderAs('live')
      await act(async () => undefined)
      expect(document.activeElement === screen.getByLabelText('Campaign link')).toBe(true)
    } finally {
      window.location.hash = ''
      frame.mockRestore()
    }
  })

  // MD-03 again: a router link sets the hash with no `hashchange`, and a
  // second press changes nothing, so the dialog never opened from the sub-nav.
  test('pressing the sub-nav’s Join with a link opens Join a Campaign, with no hash change heard', async () => {
    answerReads({ 'games.listMine': [], ...QUIET })
    await renderAs('live')
    expect(screen.queryByRole('dialog', { name: 'Join a Campaign' })).toBeNull()
    const nav = document.createElement('a')
    nav.href = '/campaigns/#join'
    nav.addEventListener('click', event => event.preventDefault())
    document.body.append(nav)
    try {
      await act(async () => {
        fireEvent.click(nav)
      })
      expect(screen.getByRole('dialog', { name: 'Join a Campaign' })).toBeTruthy()
    } finally {
      nav.remove()
    }
  })

  // LG-01: the replica holds every crewmate's pilot too (for the
  // Crew); a card names only the pilots assigned to you as yours.
  test('a crewmate’s pilot in the Campaign is not one you play', async () => {
    const { serve, gameScope, drop } = await import('../../replica/replica')
    act(() =>
      serve(
        gameScope('land-g1'),
        [],
        [
          {
            table: 'pilot',
            row: pilotFixture({ id: 'land-nell', name: 'Nell Vance', gameId: 'land-g1' }),
            version: 1,
            owner: 'u-crewmate'
          }
        ]
      )
    )
    answerReads({ 'games.listMine': [TENACITY], ...QUIET })
    await renderAs('live')
    const tenacity = card('Tenacity')
    expect(tenacity.getByText('You play CASTLE.')).toBeTruthy()
    expect(section('Your Pilots').queryByText(/Nell Vance/)).toBeNull()
    act(() => drop('pilot', 'land-nell'))
  })

  test('a card says where the campaign is: proposals open, when it last played, the next day (r7 C11)', async () => {
    const ended = Date.now() - 2 * 86_400_000
    const at = (ts: number, more: Record<string, unknown>) => ({
      _id: `ev-${ts}`,
      ts,
      kind: 'action',
      text: 'Played',
      actorId: 'u-me',
      ...more
    })
    answerReads({
      ...QUIET,
      'games.listMine': [{ ...TENACITY, sessionDays: ['2999-01-02'] }],
      'ops.pending': [
        { _id: 'pr1', entityType: 'pilot', field: 'currentHP', after: 3, reason: null }
      ],
      'changeLog.events': [
        at(ended - 60_000, { kind: 'session', session: 'start' }),
        at(ended - 30_000, { kind: 'roll' }),
        at(ended, { kind: 'session', session: 'end' })
      ]
    })
    await renderAs('live')
    const tenacity = card('Tenacity')
    expect(tenacity.getByText('Proposals')).toBeTruthy()
    expect(tenacity.getByText('1 pending')).toBeTruthy()
    expect(tenacity.getByText('Last played')).toBeTruthy()
    expect(tenacity.getByText('2 days ago')).toBeTruthy()
    expect(tenacity.getByText('Next')).toBeTruthy()
  })

  test('a Campaign with none of your pilots says so, and links to its page', async () => {
    answerReads({
      'games.listMine': [{ ...TENACITY, _id: 'land-g9', name: 'Elsewhere' }],
      ...QUIET
    })
    await renderAs('live')
    const elsewhere = card('Elsewhere')
    expect(elsewhere.getByText('You have no Pilot here yet.')).toBeTruthy()
    // Its page is one tap away, and the only link on the card.
    expect(elsewhere.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual([
      '/campaigns/land-g9'
    ])
  })

  test('in no Campaign: every pilot of yours is still listed, each name its sheet', async () => {
    answerReads({ 'games.listMine': [], ...QUIET })
    await renderAs('live')
    expect(
      section('Your Campaigns').getByText(
        'No Campaigns yet. Start one, or join with an invite link.'
      )
    ).toBeTruthy()
    const pilots = section('Your Pilots')
    // Every pilot of yours, in a Game or not, by callsign (r8 F1).
    for (const [name, id] of [
      ['Wren', 'land-wren'],
      ['CASTLE', 'land-rook']
    ] as const) {
      expect(pilots.getByRole('link', { name }).getAttribute('href')).toBe(`/pilots/${id}`)
    }
    expect(pilots.getByRole('link', { name: 'Kestrel' })).toBeTruthy()
    // The mech a pilot flies rides its line.
    const row = pilots.getByRole('link', { name: 'Wren' }).closest('li') as HTMLElement
    expect(within(row).getByRole('link', { name: 'Scrapper' })).toBeTruthy()
  })

  test('Your Pilots, bare: it offers the way to build one', async () => {
    const store = useUnits.getState()
    const held = store.list('pilot')
    await act(async () => {
      for (const pilot of held) await store.forget('pilot', pilot.id)
    })
    try {
      answerReads({ 'games.listMine': [], ...QUIET })
      await renderAs('live')
      const pilots = section('Your Pilots')
      expect(
        pilots.getByText('No Pilots yet. Build one. You don’t need a Campaign.', {
          exact: false
        })
      ).toBeTruthy()
      expect(pilots.getByRole('link', { name: '+ New Pilot' }).getAttribute('href')).toBe(
        '/pilots/new'
      )
    } finally {
      await act(async () => {
        for (const pilot of held) await store.adopt('pilot', pilot)
      })
    }
  })

  test('the head offers + New Campaign and Join; Join opens the invite screen from a link or its token', async () => {
    answerReads({ 'games.listMine': [], ...QUIET })
    const assigned: string[] = []
    const assign = spyOn(window.location, 'assign').mockImplementation((to: string | URL) => {
      assigned.push(String(to))
    })
    try {
      await renderAs('live')
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: '+ New Campaign' }))
      })
      expect(screen.getByRole('dialog', { name: 'New Campaign' })).toBeTruthy()
      await act(async () => {
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Join with a link' }))
      })
      const field = screen.getByLabelText('Campaign link')
      const join = screen.getByRole('button', { name: 'Join' })
      expect(join.hasAttribute('disabled')).toBe(true)

      fireEvent.change(field, { target: { value: 'not a link' } })
      await act(async () => {
        fireEvent.click(join)
      })
      expect(screen.getByText('That is not an invite link.')).toBeTruthy()
      expect(assigned).toEqual([])

      fireEvent.change(field, {
        target: { value: 'https://salvageunion.io/build/invite/AB12CD34EF56' }
      })
      expect(screen.queryByText('That is not an invite link.')).toBeNull()
      await act(async () => {
        fireEvent.click(join)
      })
      expect(assigned).toEqual(['/campaigns/invite/AB12CD34EF56'])
    } finally {
      assign.mockRestore()
    }
  })

  // r8 C8 (LG8-19): the Kit is a Mediator's.
  test('NPCs & Encounters shows to whoever runs a table; a plain player reads one line', async () => {
    window.location.hash = '#mediators-kit'
    answerReads({ 'games.listMine': [TENACITY], ...QUIET })
    await renderAs('live')
    expect(screen.getByText(/Make NPCs here\. Start a Campaign to make encounters\./)).toBeTruthy()
    // An NPC needs no Campaign.
    expect(screen.getByRole('link', { name: '+ Design an NPC' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+ New encounter' })).toBeNull()
    cleanup()
    answerReads({ 'games.listMine': [TENACITY, WASTES], ...QUIET })
    await renderAs('live')
    expect(screen.queryByText(/Make NPCs here\. Start a Campaign to make encounters\./)).toBeNull()
    expect(screen.getByRole('button', { name: '+ New encounter' })).toBeTruthy()
    window.location.hash = ''
  })

  test('a Campaign’s channel is a chip on its card; there is no Discord section', async () => {
    answerReads({
      'games.listMine': [TENACITY, WASTES],

      ...QUIET,
      'channelBindings.mine': {
        personal: null,
        games: [
          {
            gameId: 'land-g1',
            gameName: 'Tenacity',
            mayBind: true,
            binding: { channelId: 'c-1', channelName: 'salvage-run', boundAt: FIXTURE_NOW }
          },
          { gameId: 'land-g2', gameName: 'Wastes', mayBind: false, binding: null }
        ]
      }
    })
    await renderAs('live')
    expect(card('Tenacity').getByText('#salvage-run')).toBeTruthy()
    expect(card('Wastes').queryByText(/^#/)).toBeNull()
    expect(screen.queryByRole('region', { name: 'Discord' })).toBeNull()
  })

  test('a card waits for its Game’s reads; one whose room never answers still says its channel', async () => {
    answerReads({
      'games.listMine': [TENACITY],
      ...QUIET,
      'channelBindings.mine': {
        personal: null,
        games: [
          {
            gameId: 'land-g1',
            gameName: 'Tenacity',
            mayBind: true,
            binding: { channelId: 'c-1', channelName: 'salvage-run', boundAt: FIXTURE_NOW }
          }
        ]
      },
      'crew.vitals': undefined
    })
    await renderAs('live')
    const chip = () => card('Tenacity').queryByText('#salvage-run')
    expect(chip()).toBeNull()
    await waitFor(() => expect(chip()).not.toBeNull(), { timeout: 3000 })
  })

  test('the crew are pictures: each pilot by name with the Mech they fly, then their crawler', async () => {
    answerReads({
      'games.listMine': [TENACITY],
      ...QUIET,
      'games.listing': {
        pilots: [
          { _id: 'p1', appId: 'a-p1', ownerId: 'u-me', body: { id: 'a-p1' } },
          { _id: 'p2', appId: 'a-p2', ownerId: 'u-2', body: { id: 'a-p2' } }
        ],
        mechs: [
          { _id: 'm1', appId: 'a-m1', ownerId: 'u-me', body: { id: 'a-m1' } },
          { _id: 'm2', appId: 'a-m2', ownerId: 'u-2', body: { id: 'a-m2' } }
        ],
        crawlers: [{ _id: 'c1', appId: 'a-c1', body: { id: 'a-c1', name: 'Big Sal' } }],
        softLinks: [
          { type: 'mech-to-pilot', from: { id: 'a-m1' }, to: { id: 'a-p1' } },
          { type: 'mech-to-pilot', from: { id: 'a-m2' }, to: { id: 'a-p2' } }
        ],
        primaryCrawlerId: 'c1'
      },
      'crew.vitals': {
        viewerId: 'u-me',
        pilots: [
          {
            _id: 'p1',
            linkId: 'a-p1',
            appId: 'a-p1',
            ownerId: 'u-me',
            name: 'Rook',
            currentHP: 4,
            maxHP: 10,
            currentAP: null,
            maxAP: 5
          },
          {
            _id: 'p2',
            linkId: 'a-p2',
            appId: 'a-p2',
            ownerId: 'u-2',
            name: 'Vesper',
            currentHP: null,
            maxHP: 8,
            currentAP: null,
            maxAP: 4
          }
        ],
        mechs: [
          {
            _id: 'm1',
            linkId: 'a-m1',
            appId: 'a-m1',
            ownerId: 'u-me',
            name: 'Spectrum',
            currentSP: 6,
            maxSP: 9,
            currentEP: null,
            maxEP: 5,
            currentHeat: 2,
            maxHeat: 9
          },
          {
            _id: 'm2',
            linkId: 'a-m2',
            appId: 'a-m2',
            ownerId: 'u-2',
            name: 'Thresher',
            currentSP: null,
            maxSP: 12,
            currentEP: null,
            maxEP: 6,
            currentHeat: null,
            maxHeat: 10
          }
        ]
      }
    })
    await renderAs('live')
    const tenacity = card('Tenacity')
    // Your own first, each with the Mech they fly, their name opening their sheet.
    const crew = tenacity.getAllByRole('listitem')
    expect(crew.map(line => line.textContent)).toEqual(['RookSpectrum', 'VesperThresher'])
    expect(tenacity.getByRole('link', { name: 'Rook' }).getAttribute('href')).toBe('/pilots/a-p1')
    expect(tenacity.getByRole('link', { name: 'Vesper' }).getAttribute('href')).toBe('/pilots/a-p2')
    // The crawler they live on is a line under them.
    expect(tenacity.getByRole('link', { name: 'Big Sal' }).getAttribute('href')).toBe(
      '/crawlers/a-c1'
    )
  })

  test('a line that drops leaves New Campaign open, with the name typed', async () => {
    answerReads({
      'games.memberships': [],
      'games.listMine': [],
      'channelBindings.mine': { games: [] }
    })
    const { to } = await renderAs('live')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '+ New Campaign' }))
    })
    fireEvent.change(screen.getByRole('textbox', { name: /New Campaign name/i }), {
      target: { value: 'Rust R' }
    })
    await to('offline')
    expect(screen.getByDisplayValue('Rust R')).toBeTruthy()
  })

  test('and Join with a link, with what was pasted', async () => {
    answerReads({ ...QUIET, 'games.listMine': [] })
    const { to } = await renderAs('live')
    fireEvent.click(screen.getByRole('button', { name: 'Join with a link' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Campaign link' }), {
      target: { value: 'half-a-li' }
    })
    await to('offline')
    expect(screen.getByDisplayValue('half-a-li')).toBeTruthy()
  })

  test('offline, Your Campaigns wait for the connection', async () => {
    answerReads({})
    await renderAs('offline')
    expect(
      section('Your Campaigns').getByText(
        'You’re offline. Your Campaigns will show when you’re back.'
      )
    ).toBeTruthy()
    // Starting or joining a Game waits for the connection too.
    expect(screen.queryByRole('button', { name: '+ New Campaign' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Join with a link' })).toBeNull()
    expect(queryCalls()).toHaveLength(0)
    // Nor does the Kit say its Mediator has nothing in it.
    expect(
      screen.getByText('You’re offline. Your NPCs and encounters will show when you’re back.')
    ).toBeTruthy()
  })
})

/** Answer the Games reads, and serve the Game room's records from the table reads among them. */
function answerReads(answers: Record<string, unknown>): void {
  setQueryAnswers(answers)
  serveReads('land-g1', answers)
  serveReads('land-g2', answers)
}

afterEach(closeRooms)
