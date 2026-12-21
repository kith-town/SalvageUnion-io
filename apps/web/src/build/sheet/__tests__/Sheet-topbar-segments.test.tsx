/**
 * Plan 4.8 integration surface — top-bar actions + mobile segment switch.
 *
 *   - NO sheet has a global top-bar Edit toggle (redesign: unified edit
 *     language — editing is per-section; each Identity panel owns its own
 *     Edit button).
 *   - The segmented Pilot/Mech/Crawler switch renders only on
 *     wired compositions: one segment per present counterpart, the viewed
 *     kind marked active (aria-current, rust fill), the others linking to
 *     their wired counterpart's sheet.
 *
 * Rendered without a RouterProvider — AppLink degrades to plain anchors, so
 * hrefs are asserted directly.
 */

import { beforeAll, describe, expect, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSoftLinkStoreMock
} from '../../../components/__tests__/mockEntityStore'
import { buttonVariants } from '../../../components/index'
import { Sheet } from '../Sheet'
import { SheetEmbedContext } from '../sheetEmbed.model'
import { fakeCrawler, fakeMech, fakePilot, mechToPilot, pilotToCrawler } from './sheetFixtures'

beforeAll(hydrateStores)

// ---------------------------------------------------------------------------
// Top-bar Edit action
// ---------------------------------------------------------------------------

describe('Sheet — top-bar Edit action', () => {
  test('pilot sheet has NO Edit toggle — fields are click-to-edit', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    // Unified edit language: no global build-edit mode on the pilot sheet, and
    // no per-section one either — fields are edited by clicking the field.
    expect(screen.queryByRole('button', { name: /edit this pilot/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /edit identity/i })).toBeNull()
  })

  test('identity fields are click-to-edit with no toggle to unlock first', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    // No gate: the field is its own affordance from the first render, with no
    // section toggle to reveal it.
    expect(screen.getByRole('button', { name: /edit callsign/i })).toBeTruthy()
    // Class is picker-backed: its affordance opens the shared picker modal, so
    // its accessible name matches the visible 'Change' word (WCAG 2.5.3).
    expect(screen.getByRole('button', { name: /change class/i })).toBeTruthy()
  })

  test('mech sheet has NO Edit toggle — fields are click-to-edit', () => {
    render(
      <Sheet
        kind="mech"
        id="mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(screen.queryByRole('button', { name: /edit this mech/i })).toBeNull()
    // No per-section toggle either — fields are edited by clicking the field.
    expect(screen.queryByRole('button', { name: /edit identity/i })).toBeNull()
  })

  test('crawler sheet has NO Edit toggle — fields are click-to-edit', () => {
    render(
      <Sheet
        kind="crawler"
        id="crawler-1"
        entityStore={makeEntityLookupMock([fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(screen.queryByRole('button', { name: /edit this crawler/i })).toBeNull()
    // No per-section toggle either — fields are edited by clicking the field.
    expect(screen.queryByRole('button', { name: /edit identity/i })).toBeNull()
  })

  test('readOnly hides Edit (and Share)', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
        readOnly
      />
    )
    expect(screen.queryByRole('button', { name: /edit this pilot/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /edit identity/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /share/i })).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Mobile segment switch
// ---------------------------------------------------------------------------

describe('Sheet — mobile segment switch', () => {
  test('absent on unwired sheets', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(screen.queryByRole('navigation', { name: /assigned sheets/i })).toBeNull()
  })

  test('fully wired pilot sheet: active Pilot segment + Mech/Crawler links', () => {
    render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot, pilotToCrawler])}
      />
    )
    const nav = screen.getByRole('navigation', { name: /assigned sheets/i })
    expect(nav).toBeTruthy()
    // mobile-only row, stitched into the sticky bar (`display: none` from sm)
    expect(nav.className).toContain('su-sheet-live-segments')

    // Active segment = the viewed kind: an INK plate, never the rust primary
    // (a here-state is ink), with aria-current, and not a link.
    const variantClass = (variant: 'primary' | 'ink') =>
      buttonVariants({ variant })
        .split(' ')
        .find(c => c.startsWith('su-btn--')) as string
    const active = nav.querySelector('[aria-current="page"]')
    expect(active?.textContent).toBe('Pilot')
    expect(active?.className).not.toContain(variantClass('primary'))
    expect(active?.className).toContain(variantClass('ink'))
    expect(active?.tagName).not.toBe('A')

    // The other segments navigate to the wired counterparts' sheets.
    const links = Array.from(nav.querySelectorAll('a')).map(a => [
      a.textContent,
      a.getAttribute('href')
    ])
    expect(links).toEqual([
      ['Mech', '/mechs/mech-1'],
      ['Crawler', '/crawlers/crawler-1']
    ])
  })

  test('wired mech sheet marks Mech active', () => {
    render(
      <Sheet
        kind="mech"
        id="mech-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot])}
      />
    )
    const nav = screen.getByRole('navigation', { name: /assigned sheets/i })
    const active = nav.querySelector('[aria-current="page"]')
    expect(active?.textContent).toBe('Mech')
    const links = Array.from(nav.querySelectorAll('a')).map(a => a.getAttribute('href'))
    expect(links).toEqual(['/pilots/pilot-1'])
  })

  test('absent on a wired crawler sheet: it homes many pilots and mechs', () => {
    render(
      <Sheet
        kind="crawler"
        id="crawler-1"
        entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock([mechToPilot, pilotToCrawler])}
      />
    )
    expect(screen.queryByRole('navigation', { name: /assigned sheets/i })).toBeNull()
  })

  test('inside another screen the switch swaps the sheet there, and no second main stands (r3 I3)', () => {
    const shown: string[] = []
    const { container } = render(
      <SheetEmbedContext.Provider
        value={{
          // The host offers the mech, not the crawler: that one keeps its link.
          show: (kind, id) => (kind === 'mech' ? () => shown.push(`${kind}:${id}`) : undefined)
        }}
      >
        <Sheet
          kind="pilot"
          id="pilot-1"
          readOnly
          entityStore={makeEntityLookupMock([fakePilot, fakeMech, fakeCrawler])}
          softLinkStore={makeSoftLinkStoreMock([mechToPilot, pilotToCrawler])}
        />
      </SheetEmbedContext.Provider>
    )
    expect(container.querySelector('main')).toBeNull()
    const nav = screen.getByRole('navigation', { name: /assigned sheets/i })
    const mech = Array.from(nav.querySelectorAll('button')).find(b => b.textContent === 'Mech')
    expect(mech).toBeTruthy()
    expect(nav.querySelector('a[href*="mech-1"]')).toBeNull()
    fireEvent.click(mech as HTMLElement)
    expect(shown).toEqual(['mech:mech-1'])
    expect(nav.querySelector('a[href*="crawler-1"]')).toBeTruthy()
  })

  test('on its own page the sheet is the page’s main', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock([])}
      />
    )
    expect(container.querySelectorAll('main')).toHaveLength(1)
  })
})
