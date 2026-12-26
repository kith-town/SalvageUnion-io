/**
 * Replacement coverage for the deleted route tests (cross-links.test.tsx +
 * detail-routes.test.tsx), reframed onto the single view+edit Sheet surface:
 *
 *   1. Cross-links on the rail — a wired sheet renders rail chips that link to
 *      its wired counterparts (`/sheet/<kind>/<id>`). Anchors are asserted
 *      directly (no RouterProvider → AppLink degrades to plain `<a href>`).
 *   2. Entity-not-found — an id absent from the store renders the styled
 *      "{kind} not found" surface with a "Back to Shelves" exit link.
 *   3. Rail unassign availability — per the unified edit language the linked
 *      row's Unassign (in its ⋯, R62) is always available on editable sheets and
 *      never rendered on read-only (snapshot) sheets. It is "Unassign", not
 *      the trash Delete: it removes the link and leaves the entity alone.
 *   4. Every slot can be assigned and changed from its own sheet (ADR-037):
 *      the pilot's mech and crawler, the mech's pilot and its OWN crawler, the
 *      crawler's crew and bay.
 *
 * Fixture/store setup mirrors Sheet-topbar-segments.test.tsx.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { SoftLink } from 'game-domain/schemas/softLink'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeEntityStoreMock,
  makeSoftLinkStoreMock
} from '../../../components/__tests__/mockEntityStore'
import { openMenu } from '../../../components/__tests__/openMenu'
import { useUnits } from '../../../replica/units'
import { Sheet } from '../Sheet'
import {
  fakeCrawler,
  fakeMech,
  fakePilot,
  mechToCrawler,
  mechToPilot,
  pilotToCrawler
} from './sheetFixtures'
import { atTab } from './sheetTabs'

// Each, not All: the afterEach below un-hydrates the live store.
beforeEach(hydrateStores)

afterEach(() => {
  cleanup()
  // Reset the live store so the Unassign test (which seeds softLinks into the
  // real store to derive the link id) never leaks into other tests.
  useUnits.setState({
    pilots: [],
    mechs: [],
    crawlers: [],
    softLinks: [],
    hydrated: { pilots: false, mechs: false, crawlers: false, npcs: false, softLinks: false }
  })
})

// ---------------------------------------------------------------------------
// 1. Cross-links on the rail
// ---------------------------------------------------------------------------

/**
 * The linked-unit slots render the library Compact (`UnitRow`), whose View link is
 * labelled "View" on every row — so a link is targeted by its DESTINATION here
 * rather than by an accessible name that no longer distinguishes rows. That is
 * what these tests were ever asserting: that the cross-link points at the right
 * sheet.
 */
function linkTo(href: string): HTMLElement {
  const match = screen.getAllByRole('link').find(a => a.getAttribute('href') === href)
  if (!match) throw new Error(`no link to ${href}`)
  return match
}

// The units it is assigned to are a page of the sheet.
beforeEach(() => atTab('related'))
afterEach(() => atTab(''))

describe('Sheet — rail cross-links', () => {
  test('wired pilot sheet links to its assigned mech and home crawler', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot, pilotToCrawler])}
      />
    )
    expect(linkTo('/mechs/mech-1')).toBeTruthy()
    expect(linkTo('/crawlers/crawler-1')).toBeTruthy()
  })

  test('wired mech sheet links to its assigned pilot', () => {
    render(
      <Sheet
        kind="mech"
        id="mech-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot])}
      />
    )
    expect(linkTo('/pilots/pilot-1')).toBeTruthy()
  })

  test('wired mech sheet links to the crawler it is docked in by its own link', () => {
    render(
      <Sheet
        kind="mech"
        id="mech-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([mechToCrawler])}
      />
    )
    expect(linkTo('/crawlers/crawler-1')).toBeTruthy()
  })

  test('wired crawler sheet links to its pilots and docked mechs', () => {
    render(
      <Sheet
        kind="crawler"
        id="crawler-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot, pilotToCrawler, mechToCrawler])}
      />
    )
    // Crew = every pilot wired to the crawler; the bay = every mech docked by
    // its own mech-to-crawler link (ADR-037), not reached through a pilot.
    expect(linkTo('/pilots/pilot-1')).toBeTruthy()
    expect(linkTo('/mechs/mech-1')).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------
// 2. Entity-not-found path
// ---------------------------------------------------------------------------

describe('Sheet — entity not found', () => {
  test('unknown id renders the not-found heading + back-to-Training-Bay link', () => {
    render(
      <Sheet
        kind="pilot"
        id="does-not-exist"
        entityStore={makeEntityLookupMock([])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(screen.getByRole('heading', { name: /pilot not found/i })).toBeTruthy()

    const back = screen.getByRole('link', { name: /back to builder/i })
    expect(back.getAttribute('href')).toBe('/')
  })

  test('not-found path uses the viewed kind in the heading', () => {
    render(
      <Sheet
        kind="mech"
        id="does-not-exist"
        entityStore={makeEntityLookupMock([])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(screen.getByRole('heading', { name: /mech not found/i })).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------
// 3. Unassigning (UnitRow's Unassign — never a Delete)
// ---------------------------------------------------------------------------

/**
 * A sheet over one mock store: composition, the rail's link ids and the
 * unassign write all read the same snapshot, so a test can assert the write.
 */
function renderOver(
  kind: 'pilot' | 'mech' | 'crawler',
  id: string,
  links: SoftLink[],
  readOnly = false
) {
  const deleteFn = mock(async (_type: string, _id: string) => {})
  const store = makeEntityStoreMock({
    pilots: [fakePilot],
    mechs: [fakeMech],
    crawlers: [fakeCrawler],
    softLinks: links,
    delete: deleteFn
  })
  render(<Sheet kind={kind} id={id} store={store} readOnly={readOnly} />)
  return { deleteFn }
}

describe('Sheet — rail unassign availability (unified edit language)', () => {
  test('Unassign removes the LINK, and is not dressed as a delete', async () => {
    const { deleteFn } = renderOver('pilot', 'pilot-1', [mechToPilot])

    // The trash glyph means "destroy this mech" everywhere else it appears.
    expect(screen.queryByRole('button', { name: /^Delete Iron Fist$/i })).toBeNull()
    // R62: Unassign rides the unit Mini's ⋯.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Iron Fist actions$/i }))
    })
    await act(async () => {
      fireEvent.click(within(openMenu()).getByRole('menuitem', { name: 'Unassign' }))
    })

    expect(deleteFn).toHaveBeenCalledTimes(1)
    expect(deleteFn).toHaveBeenCalledWith('softLink', mechToPilot.id)
  })

  test('every filled slot can be unassigned: crew, bay, a mech’s pilot and crawler', () => {
    renderOver('crawler', 'crawler-1', [pilotToCrawler, mechToCrawler])
    expect(screen.getByRole('button', { name: /^Ghost actions$/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Iron Fist actions$/i })).toBeTruthy()
    cleanup()

    renderOver('mech', 'mech-1', [mechToPilot, mechToCrawler])
    expect(screen.getByRole('button', { name: /^Ghost actions$/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Iron Tortoise actions$/i })).toBeTruthy()
  })

  test('unassign is always available on an editable sheet, never on read-only', () => {
    // The rail's Unassign link id is derived from the LIVE store's softLinks
    // (composition only exposes resolved entities), so seed the real store —
    // composition + PublishButton still read the injected snapshots. Every
    // type is marked hydrated so no read starts a load that lands after act().
    useUnits.setState({
      softLinks: [mechToPilot],
      hydrated: { pilots: true, mechs: true, crawlers: true, npcs: true, softLinks: true }
    })

    const { unmount } = render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot])}
      />
    )

    // Sanity: the wired mech row is present.
    expect(linkTo('/mechs/mech-1')).toBeTruthy()

    // Collection add/remove is ALWAYS available on editable sheets — no edit
    // mode gate (redesign archetype B).
    expect(screen.getByRole('button', { name: /^Iron Fist actions$/i })).toBeTruthy()
    unmount()

    // Read-only (snapshot) sheets never expose a write.
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot])}
        readOnly
      />
    )
    expect(screen.queryByRole('button', { name: /^Iron Fist actions$/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Delete Iron Fist$/i })).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 4. Every slot assigns and changes from its own sheet
// ---------------------------------------------------------------------------

const button = (name: RegExp) => screen.queryByRole('button', { name })

describe('Sheet — every slot can be assigned from its own sheet (ADR-037)', () => {
  test('a pilot sheet assigns a mech and a crawler when empty, changes them when filled', () => {
    renderOver('pilot', 'pilot-1', [])
    expect(button(/^Assign mech to pilot$/i)).toBeTruthy()
    expect(button(/^Assign crawler to pilot$/i)).toBeTruthy()
    cleanup()

    renderOver('pilot', 'pilot-1', [mechToPilot, pilotToCrawler])
    // Filled, each changes from its Mini's ⋯ (R62).
    expect(button(/^Iron Fist actions$/i)).toBeTruthy()
    expect(button(/^Iron Tortoise actions$/i)).toBeTruthy()
    expect(button(/^Assign mech to pilot$/i)).toBeNull()
  })

  test('a mech’s crawler is its own: a pilot crewing one does not dock the mech', () => {
    // The mech flies Yara, and Yara crews the Iron Tortoise — but the mech has
    // no `mech-to-crawler` link, so its own crawler slot is empty and offers
    // the assignment rather than showing the pilot's crawler.
    renderOver('mech', 'mech-1', [mechToPilot, pilotToCrawler])
    expect(
      screen.queryAllByRole('link').some(a => a.getAttribute('href') === '/crawlers/crawler-1')
    ).toBe(false)
    expect(button(/^Assign crawler to mech$/i)).toBeTruthy()
    expect(button(/^Ghost actions$/i)).toBeTruthy()
    cleanup()

    renderOver('mech', 'mech-1', [mechToCrawler])
    expect(linkTo('/crawlers/crawler-1')).toBeTruthy()
    expect(button(/^Iron Tortoise actions$/i)).toBeTruthy()
    expect(button(/^Assign pilot to mech$/i)).toBeTruthy()
  })

  test('a crawler sheet adds crew and docks mechs, empty or not', () => {
    renderOver('crawler', 'crawler-1', [])
    expect(button(/^\+ Add Crew$/)).toBeTruthy()
    expect(button(/^\+ Assign Mech$/)).toBeTruthy()
    cleanup()

    renderOver('crawler', 'crawler-1', [pilotToCrawler, mechToCrawler])
    expect(button(/^\+ Add Crew$/)).toBeTruthy()
    expect(button(/^\+ Assign Mech$/)).toBeTruthy()
  })

  test('a read-only sheet offers no picker at all', () => {
    renderOver('pilot', 'pilot-1', [], true)
    expect(button(/assign/i)).toBeNull()
    cleanup()
    renderOver('crawler', 'crawler-1', [pilotToCrawler], true)
    expect(button(/add crew|dock mech|unassign/i)).toBeNull()
  })
})
