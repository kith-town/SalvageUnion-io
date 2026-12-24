/**
 * Shelves — the paths `Roster.test.tsx` leaves open: only your own units, the
 * Disconnected page that offers no writes, exporting a unit (and saying when
 * the download failed), the pattern shelf's verbs (open, copy, export,
 * delete, and "+ From a mech"), the personal encounter tray on the NPC shelf,
 * and the ⋯ menu's navigation verbs.
 *
 * Rendered without a router, so `useGo` falls back to `location.assign`,
 * which is observed; downloads are observed by intercepting the two browser
 * calls `downloadJson` makes. Both are restored after every test.
 */

import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { EncounterNpc } from 'game-domain/schemas/encounterNpc'
import type { MechPattern } from 'game-domain/schemas/pattern'
import {
  crawlerFixture,
  FIXTURE_NOW,
  mechFixture,
  npcFixture,
  pilotFixture,
  softLinkFixture
} from '../../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { areaAnchors } from '../../../components/unionBar/areaNav.model'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { gameScope, serve } from '../../../replica/replica'
import { holdSharedByLink } from '../../../replica/sharedByLink'
import type { SyncState } from '../../../replica/syncContext'
import { serveTableState } from '../../../replica/tableState'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()
afterAll(() => serverMocks.restore())

const { ToasterMount, toast } = await import('../../../components/index')
const { SyncContext } = await import('../../../replica/syncContext')
const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { useEncounters, useTray } = await import('../../../replica/collections')
const { useUnits } = await import('../../../replica/units')
const { usePatterns } = await import('../../../replica/collections')
const { Shelves } = await import('../Shelves')
const { ShelvesPart } = await import('../shelvesPart.model')

withSignedInBackend()

function connection(status: SyncState['status']): SyncState {
  return {
    status,
    canWrite: status === 'live',
    outdated: false
  }
}

const NIA = pilotFixture({ id: 'p-nia', name: 'Nia Vale', gameId: null })
const ROOK = pilotFixture({ id: 'p-rook', name: 'Rook', gameId: 'g1' })
const IRON_JAW = mechFixture({ id: 'm-jaw', name: 'Iron Jaw', chassisRef: 'titan', gameId: null })

const BULWARK = crawlerFixture({ id: 'c-bulwark', name: 'Bulwark', gameId: null })
// Another Game's room serves these: none of them is yours.
const TABLE_CRAWLER = crawlerFixture({ id: 'c-table', name: 'Table Crawler', gameId: 'g2' })
const CREWMATE = pilotFixture({ id: 'p-mate', name: 'Crewmate Pilot', gameId: 'g2' })
const SPARE = mechFixture({ id: 'm-spare', name: 'Spare Mech', chassisRef: 'titan', gameId: 'g2' })

const PATTERN: MechPattern = {
  id: 'pat-1',
  schemaVersion: 1,
  name: 'Brawler',
  chassisRef: 'titan',
  systems: [],
  modules: [],
  createdAt: FIXTURE_NOW
}

const GRUNT: EncounterNpc = {
  id: 'enc-1',
  schemaVersion: 1,
  gameId: null,
  refSchema: 'npcs',
  refSlug: 'veteran',
  refName: 'Veteran',
  name: 'Tray Grunt',
  currentHp: 9,
  maxHp: 9,
  statKind: 'hp',
  conditions: [],
  createdAt: FIXTURE_NOW,
  updatedAt: FIXTURE_NOW
}

// --- observed browser calls ------------------------------------------------

type Download = { filename: string; blob: Blob }
let downloads: Download[] = []
let lastBlob: Blob | null = null
let failCreate = false
let assigned: string[] = []
let assignSpy: ReturnType<typeof spyOn> | null = null

const realCreate = URL.createObjectURL
const realRevoke = URL.revokeObjectURL
const realClick = HTMLAnchorElement.prototype.click

beforeEach(async () => {
  downloads = []
  lastBlob = null
  failCreate = false
  assigned = []
  URL.createObjectURL = (blob: Blob) => {
    if (failCreate) throw new Error('Disk full')
    lastBlob = blob
    return 'blob:test'
  }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
    if (lastBlob !== null) downloads.push({ filename: this.download, blob: lastBlob })
  }
  assignSpy = spyOn(window.location, 'assign').mockImplementation((to: string | URL) => {
    assigned.push(String(to))
  })

  toast.dismiss()
  resetStores()
  setQueryAnswers({
    'games.listing': undefined,
    'games.listMine': [{ _id: 'g1', name: 'Tenacity', tableRunner: false }]
  })
  // The account room's snapshot: nothing shared yet.
  serveTableState('account', { sharing: [] })
  holdSharedByLink('account', [])
  const store = useUnits.getState()
  await store.adopt('pilot', NIA)
  await store.adopt('pilot', ROOK)
  await store.adopt('mech', IRON_JAW)
  await store.adopt('crawler', BULWARK)
  // The Game room's answer: a crewmate's pilot, an unassigned mech and the crew's crawler.
  serve(
    gameScope('g2'),
    ['pilot', 'mech', 'crawler'],
    [
      { table: 'pilot', row: CREWMATE, version: 1, owner: 'someone-else' },
      { table: 'mech', row: SPARE, version: 1, owner: null },
      { table: 'crawler', row: TABLE_CRAWLER, version: 1, owner: null }
    ]
  )
  usePatterns.setState({ mechPatterns: [PATTERN], hydrated: true })
  useTray.setState({ encounterNpcs: [GRUNT], hydrated: true })
})

afterEach(() => {
  URL.createObjectURL = realCreate
  URL.revokeObjectURL = realRevoke
  HTMLAnchorElement.prototype.click = realClick
  assignSpy?.mockRestore()
  window.location.hash = ''
  toast.dismiss()
})

// --- helpers ---------------------------------------------------------------

/** Drive the page's async hydrations to completion inside act(). */
async function settle(done: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !done(); i++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 5))
    })
  }
}

/**
 * The Training Bay's shelves (`bay`), or the Mediator's Kit the Games front
 * draws from the same page (`kit`: NPCs and Encounters, ADR-066).
 */
async function renderShelves(
  status: SyncState['status'] = 'live',
  part: 'bay' | 'kit' | 'patterns' = 'bay'
) {
  const page = (at: SyncState['status']) => (
    <SyncContext.Provider value={connection(at)}>
      <ToasterMount />
      <ShelvesPart.Provider value={part}>
        <Shelves />
      </ShelvesPart.Provider>
    </SyncContext.Provider>
  )
  const view = await act(async () => render(page(status)))
  const first = part === 'kit' ? 'NPCs' : part === 'patterns' ? 'Patterns' : 'Pilots'
  await settle(() => screen.queryByRole('region', { name: first }) !== null)
  return { to: (at: SyncState['status']) => act(async () => view.rerender(page(at))) }
}

/** Open one of the Training Bay's tabs, by the address its link goes to. */
async function openTab(part: 'mechs' | 'crawlers' | 'patterns' | 'starter' | 'pilots') {
  await act(async () => {
    window.location.hash = `#shelf-${part}`
    window.dispatchEvent(new Event('hashchange'))
  })
}

async function openMenu(name: string): Promise<HTMLElement> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `More for ${name}` }))
  })
  return screen.getByRole('menu')
}

async function choose(menu: HTMLElement, item: string) {
  await act(async () => {
    fireEvent.click(within(menu).getByRole('menuitem', { name: item }))
  })
}

async function confirmDialog(button: string) {
  const dialog = screen.getByRole('alertdialog')
  await act(async () => {
    fireEvent.click(within(dialog).getByRole('button', { name: button }))
  })
}

async function downloadedJson(index = 0): Promise<Record<string, unknown>> {
  const d = downloads[index]
  if (d === undefined) throw new Error('nothing was downloaded')
  return JSON.parse(await d.blob.text()) as Record<string, unknown>
}

// --- tests -----------------------------------------------------------------

describe('only what is yours', () => {
  test('lists your units, in a Campaign or not, and none of a Campaign’s that are not yours', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    expect(within(pilots).getByText('Nia Vale')).toBeTruthy()
    expect(within(pilots).getByText('Rook')).toBeTruthy()
    expect(within(pilots).queryByText('Crewmate Pilot')).toBeNull()
    await openTab('mechs')
    const mechs = screen.getByRole('region', { name: 'Mechs' })
    expect(within(mechs).queryByText('Spare Mech')).toBeNull()
    // The encounter tray is the Mediator's Kit, on the Games front.
    expect(screen.queryByText(/Tray Grunt/)).toBeNull()
  })

  test('has no Showing filter: a unit’s Campaign is its tag', async () => {
    await renderShelves()
    expect(screen.queryByLabelText('Showing')).toBeNull()
  })
})

describe('a unit’s Campaign', () => {
  test('is a link in its Campaign column, opening the Campaign’s page in Play; in no Campaign, none', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    const games = [...pilots.querySelectorAll('a[href^="/campaigns/"]')]
    expect(games.map(a => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Tenacity', '/campaigns/g1']
    ])
    expect(within(pilots).getByText('Tenacity').closest('li')?.textContent).toContain('Rook')
    expect(within(pilots).queryByText('Unassigned')).toBeNull()
  })
})

describe('Play, one press from the shelf', () => {
  test('each pilot line carries its Play door, to that pilot’s Play mode', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    expect(
      // In no Game there is no table to open: the door says Play solo (SB4-08).
      within(pilots).getByRole('link', { name: 'Play solo as Nia Vale' }).getAttribute('href')
    ).toBe('/pilots/p-nia/play')
    expect(within(pilots).getByRole('link', { name: 'Open table as Rook' })).toBeTruthy()
    // Mechs play through their pilot: no door of their own.
    await openTab('mechs')
    const mechs = screen.getByRole('region', { name: 'Mechs' })
    expect(within(mechs).queryByRole('link', { name: /^(Open table|Play solo)/ })).toBeNull()
  })

  test('the Training Bay lists no Campaigns: they are the Campaigns tab’s (ADR-066)', async () => {
    await renderShelves()
    expect(screen.queryByRole('region', { name: 'Campaigns' })).toBeNull()
  })
})

describe('Crawlers', () => {
  test('a Campaign’s crawler is in your Training Bay only where you run the table', async () => {
    await renderShelves()
    await openTab('crawlers')
    const crawlers = screen.getByRole('region', { name: 'Crawlers' })
    expect(within(crawlers).getByText('Bulwark')).toBeTruthy()
    expect(within(crawlers).queryByText('Table Crawler')).toBeNull()
  })

  test('as the table runner, the Campaign’s crawler is yours to keep; its crew’s units still are not', async () => {
    setQueryAnswers({
      'games.listing': undefined,
      'games.listMine': [
        { _id: 'g1', name: 'Tenacity', tableRunner: false },
        { _id: 'g2', name: 'Long Haul', tableRunner: true }
      ]
    })
    await renderShelves()
    await openTab('crawlers')
    const crawlers = screen.getByRole('region', { name: 'Crawlers' })
    expect(within(crawlers).getByText('Table Crawler')).toBeTruthy()
    await openTab('pilots')
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    expect(within(pilots).queryByText('Crewmate Pilot')).toBeNull()
  })
})

describe('What a shelf says of a unit (L9)', () => {
  test('a pilot’s card reads its class, its live HP and AP, and where its Mech goes', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    const nia = within(pilots).getByRole('link', { name: 'Nia Vale' }).closest('li') as HTMLElement
    expect(nia.textContent).toContain('scavenger')
    expect(nia.textContent).toContain('10/10')
    expect(nia.textContent).toContain('5/5')
    // The name and Sheet both open the sheet; it is in no Campaign.
    expect(within(nia).getByRole('link', { name: 'Sheet: Nia Vale' }).getAttribute('href')).toBe(
      '/pilots/p-nia'
    )
    expect(within(nia).queryByText(/^In /)).toBeNull()
    // No pilot here has a Mech: each card offers "+ Add a Mech" (ADR-066 §4).
    const add = within(pilots).getAllByRole('link', { name: '+ Add a Mech' })[0]
    expect(add?.getAttribute('href')).toMatch(/\/mechs\/new\?pilot=/)
  })
})

describe('+ New Mech', () => {
  test('asks who it is for while a pilot of yours is in a Campaign', async () => {
    await renderShelves()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '+ New Mech' }))
    })
    const items = within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map(item => item.textContent)
    // Rook is in Tenacity: built for them it lands there, theirs to fly.
    expect(items).toEqual(['For Rook in Tenacity', 'For the Training Bay'])
  })
})

describe('+ Add a Mech', () => {
  test('offers your unassigned mechs first, and assigns the one picked', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    // Nia stands beside an unassigned mech of yours: her door opens the pick.
    await act(async () => {
      fireEvent.click(within(pilots).getByRole('button', { name: 'Add a Mech to Nia Vale' }))
    })
    const dialog = screen.getByRole('dialog', { name: 'Add a Mech to Nia Vale' })
    // Building a new one stays one press away.
    expect(
      within(dialog).getByRole('link', { name: '+ Build a new Mech' }).getAttribute('href')
    ).toBe('/mechs/new?pilot=p-nia')
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('radio', { name: 'Iron Jaw' }))
    })
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Assign' }))
    })
    await settle(() => useUnits.getState().softLinks.length === 1)
    expect(useUnits.getState().softLinks.map(l => [l.type, l.from.id, l.to.id])).toEqual([
      ['mech-to-pilot', 'm-jaw', 'p-nia']
    ])
    expect(await screen.findByText('Assigned Iron Jaw to Nia Vale.')).toBeTruthy()
  })

  test('with no unassigned mech beside the pilot, it is the link to build one', async () => {
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    // Rook is in a Game where no mech of yours stands: straight to the wizard.
    const row = within(pilots).getByText('Rook').closest('li') as HTMLElement
    expect(within(row).getByRole('link', { name: '+ Add a Mech' }).getAttribute('href')).toBe(
      '/mechs/new?pilot=p-rook'
    )
  })
})

describe('a mech a pilot of yours flies', () => {
  test('stands beside them on their card, with its own readings', async () => {
    await useUnits.getState().adopt('softLink', softLinkFixture('mech-to-pilot', 'm-jaw', 'p-nia'))
    await renderShelves()
    const pilots = screen.getByRole('region', { name: 'Pilots' })
    const nia = within(pilots).getByRole('link', { name: 'Nia Vale' }).closest('li') as HTMLElement
    expect(within(nia).getByRole('link', { name: 'Iron Jaw' }).getAttribute('href')).toBe(
      '/mechs/m-jaw'
    )
    expect(nia.textContent).toContain('titan')
    // "+ Add a Mech" still offers only the mechs no pilot flies.
    expect(within(pilots).queryByRole('button', { name: 'Add a Mech to Rook' })).toBeNull()
    // The Mechs shelf lists it too, its line naming and linking its pilot (r4 E20).
    await openTab('mechs')
    const mechs = screen.getByRole('region', { name: 'Mechs' })
    const line = within(mechs).getByRole('link', { name: 'Iron Jaw' }).closest('tr') as HTMLElement
    expect(within(line).getByRole('link', { name: 'Nia Vale' }).getAttribute('href')).toBe(
      '/pilots/p-nia'
    )
  })
})

describe('a pilot’s Rename… (r4 E20)', () => {
  test('changes its callsign and its name from the shelf, and writes neither blank', async () => {
    await renderShelves()
    await choose(await openMenu('Nia Vale'), 'Rename…')
    const dialog = await screen.findByRole('dialog')
    const callsign = within(dialog).getByRole('textbox', { name: 'Callsign' }) as HTMLInputElement
    const name = within(dialog).getByRole('textbox', { name: 'Name' }) as HTMLInputElement
    expect(name.value).toBe('Nia Vale')
    await act(async () => {
      fireEvent.change(name, { target: { value: ' ' } })
    })
    expect(within(dialog).getByRole('button', { name: 'Rename' }).hasAttribute('disabled')).toBe(
      true
    )
    await act(async () => {
      fireEvent.change(callsign, { target: { value: 'Wren' } })
      fireEvent.change(name, { target: { value: 'Nia Vale II' } })
    })
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Rename' }))
    })
    await settle(() => useUnits.getState().pilots.find(p => p.id === 'p-nia')?.callsign === 'Wren')
    const renamed = useUnits.getState().pilots.find(p => p.id === 'p-nia')
    expect([renamed?.callsign, renamed?.name]).toEqual(['Wren', 'Nia Vale II'])
  })
})

describe('Homebrew on a shelf (ruleset §3.9, L9)', () => {
  test('the pattern and NPC shelves wear the one HOMEBREW stamp; a shelf of your units wears none', async () => {
    const stamped = (id: string) =>
      /homebrew/i.test(document.querySelector(`#${id} thead`)?.textContent ?? '')
    await renderShelves()
    expect(stamped('shelf-patterns')).toBe(true)
    expect(stamped('shelf-pilots')).toBe(false)
    expect(stamped('shelf-mechs')).toBe(false)
    cleanup()
    await renderShelves('live', 'kit')
    expect(stamped('shelf-npcs')).toBe(true)
  })
})

describe('Disconnected', () => {
  test('a line that drops leaves Rename open, with what was typed', async () => {
    const { to } = await renderShelves()
    await choose(await openMenu('Nia Vale'), 'Rename…')
    const [field] = within(screen.getByRole('dialog')).getAllByRole('textbox')
    fireEvent.change(field as HTMLElement, { target: { value: 'Half a na' } })
    await to('offline')
    expect(within(screen.getByRole('dialog')).getByDisplayValue('Half a na')).toBeTruthy()
  })

  test('shows what it holds, and offers nothing that writes', async () => {
    await renderShelves('offline')
    expect(screen.getByText('Nia Vale')).toBeTruthy()
    expect(screen.queryByRole('link', { name: '+ New Pilot' })).toBeNull()
    expect(screen.queryByRole('button', { name: '+ From a Mech' })).toBeNull()

    const menu = await openMenu('Nia Vale')
    // No row offers a Copy it could not write (r6 E9).
    expect(within(menu).queryByRole('menuitem', { name: 'Make a copy' })).toBeNull()
    // A Training Bay pilot's Delete asks nothing (its notice undoes it), so it wears no ellipsis.
    for (const verb of ['Move to a Campaign…', 'Delete']) {
      expect(within(menu).getByRole('menuitem', { name: verb }).hasAttribute('data-disabled')).toBe(
        true
      )
    }
    // Reading and exporting stay open.
    expect(
      within(menu).getByRole('menuitem', { name: 'Export' }).hasAttribute('data-disabled')
    ).toBe(false)
  })
})

describe('a unit’s ⋯ menu', () => {
  test('Export downloads the unit as a named file, and says so', async () => {
    await renderShelves()
    await choose(await openMenu('Nia Vale'), 'Export')
    await settle(() => downloads.length > 0)
    expect(downloads[0]?.filename).toBe('salvageunion-pilot-nia-vale.json')
    expect(await screen.findByText('Exported Nia Vale.')).toBeTruthy()
  })

  test('a failed export says so in a toast', async () => {
    failCreate = true
    await renderShelves()
    await choose(await openMenu('Nia Vale'), 'Export')
    expect(await screen.findByText('That export did not download. Try again.')).toBeTruthy()
    expect(downloads).toHaveLength(0)
  })

  test('Open goes to its sheet', async () => {
    await renderShelves()
    await choose(await openMenu('Nia Vale'), 'Open')
    expect(assigned).toEqual(['/pilots/p-nia'])
  })

  test('Move to a Campaign… with no Campaign offers + New Campaign, never a dead end (r4 E15)', async () => {
    setQueryAnswers({ 'games.listing': undefined, 'games.listMine': [] })
    await renderShelves()
    await openTab('mechs')
    await choose(await openMenu('Iron Jaw'), 'Move to a Campaign…')
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('You are in no Campaign to move it to.')
    expect(within(dialog).getByRole('button', { name: '+ New Campaign' })).toBeTruthy()
  })

  test('a mech’s Save as pattern opens its dialog over the Hangar', async () => {
    await renderShelves()
    await openTab('mechs')
    await choose(await openMenu('Iron Jaw'), 'Save as pattern')
    const name = screen.getByRole('textbox', { name: 'Pattern name' }) as HTMLInputElement
    expect(name.value).toBe('Iron Jaw')
    expect(assigned).toEqual([])
  })
})

describe('Patterns', () => {
  test('its stamps sort; its tab, the Homebrew mark beside it, stays a title (L2)', async () => {
    await renderShelves()
    await openTab('patterns')
    const shelf = document.getElementById('shelf-patterns') as HTMLElement
    expect(shelf.querySelectorAll('thead button.su-ledger__sort').length).toBeGreaterThan(0)
    expect(shelf.querySelector('.su-entity-compact__notch button')).toBeNull()
  })

  test('+ From a mech lists the mechs to start from', async () => {
    await renderShelves()
    await openTab('patterns')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '+ From a Mech' }))
    })
    expect(screen.queryByRole('menuitem', { name: 'Spare Mech' })).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Iron Jaw' }))
    })
    const name = screen.getByRole('textbox', { name: 'Pattern name' }) as HTMLInputElement
    expect(name.value).toBe('Iron Jaw')
    expect(assigned).toEqual([])
  })

  test('the Patterns page is this shelf alone: its rows, its menu and + From a Mech (r2 G5)', async () => {
    await renderShelves('live', 'patterns')
    expect(screen.queryByRole('region', { name: 'Pilots' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Mechs' })).toBeNull()
    const shelf = within(screen.getByRole('region', { name: 'Patterns' }))
    expect(shelf.getByRole('link', { name: 'Brawler' })).toBeTruthy()
    // Build With This is the row's own button, in sight (r3 L5), not a menu row.
    expect(shelf.getByRole('button', { name: 'Build With This: Brawler' }).textContent).toBe(
      'Build With This'
    )
    const menu = await openMenu('Brawler')
    expect(within(menu).queryByRole('menuitem', { name: 'Build With This' })).toBeNull()
    expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toBeTruthy()
    await act(async () => {
      fireEvent.keyDown(menu, { key: 'Escape' })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '+ From a Mech' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Iron Jaw' }))
    })
    expect((screen.getByRole('textbox', { name: 'Pattern name' }) as HTMLInputElement).value).toBe(
      'Iron Jaw'
    )
  })

  test('Build With This makes the mech in one press and lands on it (r4 E23)', async () => {
    await renderShelves()
    await openTab('patterns')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Build With This: Brawler' }))
    })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await settle(() => assigned.length > 0)
    const built = useUnits.getState().mechs.find(m => m.name === 'Brawler 1')
    expect(built?.chassisRef).toBe('titan')
    expect(assigned).toEqual([`/mechs/${built?.id}`])
  })

  test('with no mechs, + From a mech says to build one first', async () => {
    await useUnits.getState().forget('mech', 'm-jaw')
    await renderShelves()
    await openTab('patterns')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '+ From a Mech' }))
    })
    expect(
      screen.getByRole('menuitem', { name: 'Build a Mech first' }).hasAttribute('data-disabled')
    ).toBe(true)
  })

  test('Open goes to the pattern', async () => {
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Open')
    expect(assigned).toEqual(['/p/pattern/pat-1'])
  })

  test('Copy copies at once, opens Rename on the copy, and its notice opens the copy (r6 E9)', async () => {
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Make a copy')
    // A copy only adds: nothing asks first.
    await settle(() => usePatterns.getState().mechPatterns.length === 2)
    expect(
      usePatterns
        .getState()
        .mechPatterns.map(p => p.name)
        .sort()
    ).toEqual(['Brawler', 'Brawler 2'])
    expect(await screen.findByText('Copied Brawler.')).toBeTruthy()
    // The copy waits in Rename, its name selected: Escape keeps `Brawler 2`.
    const field = (await screen.findByRole('textbox', { name: 'Pattern name' })) as HTMLInputElement
    expect(field.value).toBe('Brawler 2')
    await act(async () => {
      fireEvent.keyDown(field, { key: 'Escape' })
    })
    await settle(() => screen.queryByRole('textbox', { name: 'Pattern name' }) === null)
    const copy = usePatterns.getState().mechPatterns.find(p => p.name === 'Brawler 2')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open the copy' }))
    })
    expect(assigned).toEqual([`/p/pattern/${copy?.id}`])
  })

  test('Export downloads the pattern', async () => {
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Export')
    expect(downloads[0]?.filename).toBe('salvageunion-pattern-brawler.json')
    expect(JSON.stringify(await downloadedJson())).toContain('Brawler')
    expect(await screen.findByText('Exported Brawler.')).toBeTruthy()
  })

  test('Delete asks nothing: the row goes, and the pattern is deleted once its Undo notice goes (r6 E3)', async () => {
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Delete')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const shelf = screen.getByRole('region', { name: 'Patterns' })
    expect(within(shelf).queryByRole('link', { name: 'Brawler' })).toBeNull()
    // Held while the notice shows, so its shared links still work.
    expect(usePatterns.getState().mechPatterns).toHaveLength(1)
    expect(await screen.findByText('Deleted Brawler.')).toBeTruthy()
    await act(async () => {
      toast.dismiss()
    })
    await settle(() => usePatterns.getState().mechPatterns.length === 0)
    expect(usePatterns.getState().mechPatterns).toHaveLength(0)
  })

  test('a public pattern’s delete says its link stops working (r8 E4)', async () => {
    serveTableState('account', {
      sharing: [
        {
          appId: 'pat-1',
          body: { visibility: 'link', gameId: null, builtCount: 0, homebrew: false }
        }
      ]
    })
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Delete')
    expect(await screen.findByText('Deleted Brawler. Its public link stops working.')).toBeTruthy()
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    })
  })

  test('Share… rides the row’s ⋯ menu (r8 E4)', async () => {
    await renderShelves()
    await openTab('patterns')
    const menu = await openMenu('Brawler')
    expect(within(menu).getByRole('menuitem', { name: 'Share…' })).toBeTruthy()
  })

  test('its Undo keeps the pattern, and writes nothing', async () => {
    await renderShelves()
    await openTab('patterns')
    await choose(await openMenu('Brawler'), 'Delete')
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    })
    const shelf = screen.getByRole('region', { name: 'Patterns' })
    expect(within(shelf).getByRole('link', { name: 'Brawler' })).toBeTruthy()
    await act(async () => {
      toast.dismiss()
    })
    expect(usePatterns.getState().mechPatterns).toHaveLength(1)
  })
})

describe('the Mechs shelf (r8 E2, E9)', () => {
  test('lists the Mech changed last first, and marks one behind its pattern', async () => {
    const store = useUnits.getState()
    await store.adopt(
      'mech',
      mechFixture({
        id: 'm-new',
        name: 'Newest',
        chassisRef: 'titan',
        gameId: null,
        updatedAt: '2099-01-01T00:00:00.000Z'
      })
    )
    usePatterns.setState({
      mechPatterns: [{ ...PATTERN, systems: ['armour-plating'] }],
      hydrated: true
    })
    await store.adopt(
      'mech',
      mechFixture({
        id: 'm-behind',
        name: 'Behind One',
        chassisRef: 'titan',
        gameId: null,
        systems: [],
        modules: [],
        sourcePattern: 'pat-1'
      })
    )
    window.location.hash = '#shelf-mechs'
    await renderShelves()
    window.location.hash = ''
    const shelf = document.getElementById('shelf-mechs') as HTMLElement
    const names = within(shelf)
      .getAllByRole('link')
      .map(link => link.textContent)
      .filter(text => text === 'Newest' || text === 'Iron Jaw')
    expect(names[0]).toBe('Newest')
    expect(within(shelf).getByText('Brawler · behind')).toBeTruthy()
  })
})

describe('the encounter tray on the NPC shelf', () => {
  test('a tray NPC is listed as such, and Delete… removes it from the tray', async () => {
    await renderShelves('live', 'kit')
    const npcs = screen.getByRole('region', { name: 'NPCs' })
    expect(within(npcs).getByText(/Tray Grunt/)).toBeTruthy()
    expect(within(npcs).getByText('Tray')).toBeTruthy()

    await choose(await openMenu('Tray Grunt'), 'Delete…')
    await confirmDialog('Delete')
    await settle(() => useTray.getState().encounterNpcs.length === 0)
    expect(useTray.getState().encounterNpcs).toHaveLength(0)
  })
})

// MD3-03: an earlier Game delete left its field in the Kit as loose Tray rows.
describe('rows left over from a deleted Campaign’s field', () => {
  const SECOND: EncounterNpc = { ...GRUNT, id: 'enc-2', name: 'Tray Mauler' }

  test('the Kit says what they are in one line, and Remove them asks first', async () => {
    useTray.setState({ encounterNpcs: [GRUNT, SECOND], hydrated: true })
    await renderShelves('live', 'kit')
    const npcs = screen.getByRole('region', { name: 'NPCs' })
    expect(
      within(npcs).getByText(
        'The 2 units marked Tray were on the field of a Campaign deleted earlier.'
      )
    ).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(npcs).getByRole('button', { name: 'Remove them' }))
    })
    // Nothing is destroyed without the Mediator: the rows stand until confirmed.
    expect(useTray.getState().encounterNpcs).toHaveLength(2)
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Tray Grunt and Tray Mauler')
    await confirmDialog('Remove')
    await settle(() => useTray.getState().encounterNpcs.length === 0)
    expect(useTray.getState().encounterNpcs).toHaveLength(0)
    await settle(() => screen.queryByRole('button', { name: 'Remove them' }) === null)
    expect(screen.queryByText(/marked Tray/)).toBeNull()
  })

  test('one row reads in the singular; with none, there is no notice', async () => {
    await renderShelves('live', 'kit')
    expect(
      screen.getByText('The 1 unit marked Tray was on the field of a Campaign deleted earlier.')
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove it' })).toBeTruthy()
    cleanup()
    useTray.setState({ encounterNpcs: [], hydrated: true })
    await renderShelves('live', 'kit')
    expect(screen.queryByText(/marked Tray/)).toBeNull()
  })

  test('where nothing can be written the line stands, with no button', async () => {
    await renderShelves('offline', 'kit')
    expect(screen.getByText(/marked Tray/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove it' })).toBeNull()
  })
})

// MD3-08: an NPC's delete spoke of crews and browsers, and left it in its encounters.
describe('deleting an NPC from the Kit', () => {
  test('the confirm names the encounters that use it, and it leaves them', async () => {
    const now = FIXTURE_NOW
    const vex = npcFixture({ id: 'n-vex', name: 'Warlord Vex', gameId: 'g1' })
    await act(async () => {
      await useUnits.getState().adopt('npc', vex)
    })
    const fielded = {
      id: 'o-vex',
      refSchema: 'npcs' as const,
      refSlug: '',
      name: 'Warlord Vex',
      maxHp: 6,
      statKind: 'hp' as const,
      built: { npcId: 'n-vex', name: 'Warlord Vex', actions: [], traits: [] }
    }
    const raider = { ...fielded, id: 'o-raider', refSlug: 'raider', name: 'Raider' }
    const { built: _built, ...bookRaider } = raider
    const encounter = (id: string, name: string, opposition: unknown[]) => ({
      id,
      schemaVersion: 1,
      name,
      opposition,
      tables: [],
      notes: '',
      createdAt: now,
      updatedAt: now
    })
    useEncounters.setState({
      encounters: [
        encounter('e1', 'The Relay', [fielded, bookRaider]),
        encounter('e2', 'The Gap', [fielded]),
        encounter('e3', 'Elsewhere', [bookRaider])
      ],
      hydrated: true
    } as never)
    await renderShelves('live', 'kit')
    await choose(await openMenu('Warlord Vex'), 'Delete…')
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain(
      'Warlord Vex is in The Relay and The Gap, and will be removed from them.'
    )
    expect(dialog.textContent).not.toMatch(/crew|browser|for everyone/i)
    await confirmDialog('Delete')
    await settle(() => useUnits.getState().npcs.length === 0)
    await settle(() => useEncounters.getState().get('e2')?.opposition.length === 0)
    expect(useUnits.getState().npcs).toHaveLength(0)
    expect(useEncounters.getState().encounters.map(e => e.opposition.map(o => o.name))).toEqual([
      ['Raider'],
      [],
      ['Raider']
    ])
  })
})

// SB-07: every in-page link in Build's sub-nav has its target on the Training Bay.
describe('Build’s sub-nav', () => {
  test('each in-page link lands on a shelf', async () => {
    await renderShelves()
    const anchors = areaAnchors('build')
    expect(anchors.length).toBeGreaterThan(0)
    for (const id of anchors) expect(document.getElementById(id)).not.toBeNull()
  })
})

describe('finding a Mech, and its pattern (r5 D4)', () => {
  test('the Mechs shelf names each build’s pattern, and its find box keeps what matches', async () => {
    await useUnits.getState().adopt(
      'mech',
      mechFixture({
        id: 'm-dig',
        name: 'Digger 2',
        chassisRef: 'titan',
        gameId: null,
        sourcePattern: 'pat-1'
      })
    )
    await renderShelves()
    await openTab('mechs')
    const mechs = screen.getByRole('region', { name: 'Mechs' })
    expect(within(mechs).getByText('Brawler')).toBeTruthy()
    const find = within(mechs).getByRole('searchbox', { name: 'Find a Mech' })
    await act(async () => {
      fireEvent.change(find, { target: { value: 'brawl' } })
    })
    expect(within(mechs).getByRole('link', { name: 'Digger 2' })).toBeTruthy()
    // A hidden line still sizes the columns (chrome K17), unread: no line, no link.
    expect(within(mechs).queryByRole('link', { name: 'Iron Jaw' })).toBeNull()
    await act(async () => {
      fireEvent.change(find, { target: { value: 'nothing like it' } })
    })
    expect(within(mechs).getByText('None matches “nothing like it”.')).toBeTruthy()
  })

  test('one pattern has no find box: there is nothing to tell apart', async () => {
    await renderShelves('live', 'patterns')
    const patterns = screen.getByRole('region', { name: 'Patterns' })
    expect(within(patterns).queryByRole('searchbox')).toBeNull()
  })
})
