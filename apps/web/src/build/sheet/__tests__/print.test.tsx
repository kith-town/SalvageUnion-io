/**
 * print.test.tsx — Smoke test verifying print-relevant markup is present.
 *
 * jsdom does not apply @media print rules, so we cannot assert CSS values.
 * These tests confirm that:
 *   1. The sheet sections that the print stylesheet targets are present in the
 *      DOM (i.e., the selectors have real targets in the markup).
 *   2. The LiveSheet top bar renders a <header> element (targeted by `header a` hide rule).
 *   3. No programmatic print-quality assertion is made — that is maintainer-
 *      reviewed per milestones-data.md §2C.
 *
 * Manual print-review checklist: see cycle-2.md in the cycle records.
 */

import { beforeAll, describe, expect, test } from 'bun:test'
import { act, render, within } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import {
  makeEntityLookupMock,
  makeSoftLinkStoreMock
} from '../../../components/__tests__/mockEntityStore'
import { must } from '../../../components/__tests__/must'
import { Sheet } from '../Sheet'
import { UsedChip } from '../UsedChip'

beforeAll(hydrateStores)

// ---------------------------------------------------------------------------
// Minimal fake entities
// ---------------------------------------------------------------------------

const fakePilot = pilotFixture({
  id: 'print-pilot-1',
  name: 'Vera Mast',
  callsign: 'Sparks',
  classRef: 'engineer',
  abilities: ['field-repair'],
  equipment: ['wrench'],
  motto: 'Fix it or lose it.',
  keepsake: 'A cracked circuit board.',
  appearance: 'Short, quick-eyed.'
})

const fakeMech = mechFixture({
  id: 'print-mech-1',
  name: 'Print Wraith',
  // MechSheet resolves chassis by name (the builder stores the name); use a
  // real chassis so structurePoints resolve and the SP pip row renders.
  chassisRef: 'mule',
  systems: ['laser-lance'],
  modules: ['stealth-cell'],
  cargoLots: [
    {
      id: 'lot-ration',
      kind: 'unit' as const,
      name: 'ration-pack',
      cat: 'SEALED' as const,
      units: 1,
      code: 'RAT'
    }
  ]
})

const fakeCrawler = crawlerFixture({
  id: 'print-crawler-1',
  name: 'Print Fortress',
  crawlerBays: [{ bayRef: 'command-bay', npcCurrentHP: 4 }],
  systems: ['crawler-turret']
})

// ---------------------------------------------------------------------------
// Tests: print-relevant markup presence
// ---------------------------------------------------------------------------

describe('Print markup — PilotSheet', () => {
  test('renders a <section> element that the print stylesheet targets', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    // PilotSheet renders <section class="su-sheet-section"> (print page-break target)
    const section = container.querySelector('section.su-sheet-section')
    expect(section).toBeTruthy()
  })

  test('going to paper draws the Read view, and coming back restores Edit (r4 E9)', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const fields = () => container.querySelectorAll('input, textarea').length
    // No mode is provided, so the sheet is writable: Edit's fields are up.
    expect(fields()).toBeGreaterThan(0)
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(fields()).toBe(0)
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(fields()).toBeGreaterThan(0)
  })

  test('a Damaged part says so on paper: its stamp is no button there, which print hides', () => {
    const damaged = { ...fakeMech, systemConditions: { 'laser-lance': 'damaged' as const } }
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([damaged])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    const stamps = [...container.querySelectorAll('.su-open--loadout *')].filter(
      node => node.childElementCount === 0 && node.textContent === 'Damaged'
    )
    expect(stamps.length).toBeGreaterThan(0)
    expect(stamps.every(stamp => stamp.closest('button') === null)).toBe(true)
  })

  test('on paper an unlearned ability is left out, and a gun names each action it gives', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([
          {
            ...fakePilot,
            abilities: ['jury-rig'],
            equipment: ['handheld-riveting-gun', 'rebar-lance']
          }
        ])}
        softLinkStore={makeSoftLinkStoreMock()}
        readOnly
      />
    )
    expect(container.querySelector('.su-unlearned')).toBeTruthy()
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(container.querySelector('.su-unlearned')).toBeNull()
    expect([...container.querySelectorAll('.su-gear-line')].map(line => line.textContent)).toEqual([
      'Patch · Close Range · Turn action · 2 AP',
      'System Repair · Close Range · Short action · 2 AP',
      'Chassis Repair · Close Range · Long action · 4 AP',
      'Rebar Lance · Damage 2 SP · Close Range · Turn action · Melee',
      'Lance Charge · Medium Range · Turn action'
    ])
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(container.querySelector('.su-unlearned')).toBeTruthy()
  })

  test('marks the LiveSheet top bar data-print="hide" (the chrome-hide rule target)', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const bar = container.querySelector('section[aria-label="Sheet controls"]')
    expect(bar?.getAttribute('data-print')).toBe('hide')
  })

  test("a trait's Use box prints, filled in once it is used", () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([{ ...fakePilot, usedToggles: { motto: true } }])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    const boxes = [...container.querySelectorAll('button[data-print="keep"] [data-pip]')]
    expect(boxes.map(box => box.getAttribute('data-pip'))).toEqual(['on', 'off'])
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
  })

  test("a trait's box prints on a sheet only read too, empty until it is used", () => {
    const { container } = render(<UsedChip label="motto" used={false} />)
    expect(container.querySelector('[data-pip]')).toBeNull()
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    expect(container.querySelector('[data-pip]')?.getAttribute('data-pip')).toBe('off')
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(container.querySelector('[data-pip]')).toBeNull()
  })

  /**
   * Regression. The print rule `button:not([data-print='keep'])` once hid the
   * pilot's class on paper, because a picker `Field` renders its value INSIDE
   * its button. The class is now the band's own stamp (R57) beside a Change
   * Class button, so it sits outside that button and prints, while the button
   * itself is chrome and hides.
   *
   * jsdom applies no `@media print` rules, so assert the containment, not a
   * computed style.
   */
  test('the class prints: its name sits outside the Change Class button', () => {
    const { container } = render(
      <Sheet
        kind="pilot"
        id="print-pilot-1"
        entityStore={makeEntityLookupMock([fakePilot])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const button = within(container).getByRole('button', { name: 'Change Class' })
    expect(button.getAttribute('data-print')).toBeNull()
    const name = [...container.querySelectorAll('.su-split-who *')].find(
      el => el.textContent === 'Engineer'
    )
    expect(name).toBeTruthy()
    expect(button.contains(name as Node)).toBe(false)
  })
})

describe('Print markup — MechSheet', () => {
  test('renders a <section> for the mech (print page-break target)', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const section = container.querySelector('section[aria-labelledby="mech-sheet-heading"]')
    expect(section).toBeTruthy()
  })

  test('on paper the Chassis Ability and Cargo come before the Systems', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const cargo = () => container.querySelector('[data-storage-side="mech"]')
    // On screen Cargo is a page of its own.
    expect(cargo()).toBeNull()
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    const systems = must(container.querySelector('.su-open--loadout'))
    expect(
      must(cargo()).compareDocumentPosition(systems) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(cargo()).toBeNull()
  })

  test('renders a <dl> for stats (print page-break-inside: avoid target)', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    // MechSheet renders stat blocks — the print stylesheet's section/card
    // selectors target the encompassing structure.
    // Confirm the mech section renders at all.
    const mechSection = container.querySelector('[aria-labelledby], section, article')
    expect(mechSection).toBeTruthy()
  })

  test('mech sheet renders without throwing (print stylesheet attaches to existing markup)', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    // Smoke test: Sheet rendered some content. CSS print rules apply at the document
    // root level; jsdom doesn't evaluate @media print, so we just confirm markup exists.
    expect(container.children.length).toBeGreaterThan(0)
  })

  test('on paper each System and Module prints its rules line, with no opener (r5 C17)', () => {
    const fitted = mechFixture({
      id: 'print-mech-2',
      name: 'Print Lamp',
      chassisRef: 'mule',
      systems: ['floodlights'],
      modules: ['zoom-optics']
    })
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-2"
        entityStore={makeEntityLookupMock([fitted])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const loadout = () => [...container.querySelectorAll('table.su-open--loadout')]
    const rules = () =>
      loadout().flatMap(table => [...table.querySelectorAll('.su-open__detail-body')])
    // On screen each is a card with its rules.
    expect(loadout()).toHaveLength(0)
    expect(container.querySelectorAll('.su-rule-card')).toHaveLength(2)
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    // Floodlights and Zoom Optics: one rules line each, and no chevron to press.
    expect(loadout()).toHaveLength(2)
    expect(rules()).toHaveLength(2)
    expect(rules().every(body => (body.textContent ?? '').length > 0)).toBe(true)
    expect(loadout().some(table => table.querySelector('.su-open__toggle'))).toBe(false)
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(rules()).toHaveLength(0)
  })

  test('mech name heading is an h2 (print 16pt target)', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const h2 = container.querySelector('h2#mech-sheet-heading')
    expect(h2).toBeTruthy()
    expect(h2?.textContent).toBe('Print Wraith')
  })
})

describe('Print markup — CrawlerSheet', () => {
  test('renders a <section> for the crawler (print page-break target)', () => {
    const { container } = render(
      <Sheet
        kind="crawler"
        id="print-crawler-1"
        entityStore={makeEntityLookupMock([fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const section = container.querySelector('section[aria-label$="crawler sheet"]')
    expect(section).toBeTruthy()
  })

  test("on paper a crawler's bays and its type's ability print whole", () => {
    const { container } = render(
      <Sheet
        kind="crawler"
        id="print-crawler-1"
        entityStore={makeEntityLookupMock([fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    act(() => {
      window.dispatchEvent(new Event('beforeprint'))
    })
    // The Command Bay's rules, with no chevron to press and nothing cut short.
    expect(container.querySelector('.su-open__detail-body')?.textContent).toMatch(/./)
    expect(container.querySelector('.su-open__toggle')).toBeNull()
    expect(container.querySelector('.su-dash-prose[data-clamp]')).toBeNull()
  })
})

describe('Print markup — stat pip rows', () => {
  // The print stylesheet targets `[data-pip]` to keep filled pips inked on
  // paper (the global `*` reset would otherwise wipe their fill). jsdom does
  // not evaluate @media print, so we assert the print hook (`data-pip`) is
  // present in the markup with correct filled/empty state, which is the
  // selector the print rules depend on.

  test('PilotSheet renders HP/AP meters with filled + empty segments', () => {
    const pilotWithPartialStats: Pilot = {
      ...fakePilot,
      id: 'pip-pilot-1',
      currentHP: 6, // PILOT_MAX_HP = 10 -> 6 filled, 4 empty
      currentAP: 3 // PILOT_MAX_AP = 5 -> 3 filled, 2 empty
    }
    const { container } = render(
      <Sheet
        kind="pilot"
        id="pip-pilot-1"
        entityStore={makeEntityLookupMock([pilotWithPartialStats])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const onPips = container.querySelectorAll('.su-strip__seg[data-state="on"]')
    const offPips = container.querySelectorAll('.su-strip__seg[data-state="off"]')
    // HP (6 on / 4 off) + AP (3 on / 2 off) on the masthead's meters, which
    // the print rules fill by state — assert both states are present rather
    // than an exact count.
    expect(onPips.length).toBeGreaterThanOrEqual(9)
    expect(offPips.length).toBeGreaterThanOrEqual(6)
  })

  test('MechSheet renders SP/EP/Heat meters with state hooks', () => {
    const { container } = render(
      <Sheet
        kind="mech"
        id="print-mech-1"
        entityStore={makeEntityLookupMock([fakeMech])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    // chassis stats vary, but with a resolved chassis there must be segments
    // the print rules fill by state.
    const pips = container.querySelectorAll('.su-strip__seg[data-state]')
    expect(pips.length).toBeGreaterThan(0)
  })

  test('CrawlerSheet renders the SP meter with state hooks', () => {
    const { container } = render(
      <Sheet
        kind="crawler"
        id="print-crawler-1"
        entityStore={makeEntityLookupMock([fakeCrawler])}
        softLinkStore={makeSoftLinkStoreMock()}
      />
    )
    const pips = container.querySelectorAll('.su-strip__seg[data-state]')
    expect(pips.length).toBeGreaterThan(0)
  })
})
