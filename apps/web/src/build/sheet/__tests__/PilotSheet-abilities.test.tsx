/**
 * PilotSheet — ability live-play affordances (Slice D)
 *
 * Asserts that:
 *   1. The ability's fixed AP cost is displayed.
 *   2. "Spend AP" (in the ability's "⋯", its chip group's last slot) decrements
 *      the pilot's currentAP by the cost (clamped at 0).
 *   3. "Spend AP" is disabled when the pilot has insufficient AP.
 *   4. The used/recharge toggle persists to usedAbilities and reflects seed state.
 *   5. readOnly suppresses spend + toggle affordances.
 *
 * Uses dep-injected store stubs (no mock.module()). Ability slugs are real
 * salvageunion-reference ability names so resolution exercises the full path.
 */

import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Pilot } from 'game-domain/schemas/pilot'
import { expandCards } from '../../../components/__tests__/expandCards'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import { openMenu } from '../../../components/__tests__/openMenu'
import { EntitySurfaceProvider } from '../../../components/index'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { PilotSheet } from '../PilotSheet'

beforeAll(hydrateStores)

/** Open an ability's "⋯" (its chip group's last slot, C8) and pick an item. */
async function choose(ability: string, item: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `More for ${ability}` }))
  })
  const menu = openMenu()
  await act(async () => {
    fireEvent.click(within(menu).getByRole('menuitem', { name: item }))
  })
}

// "Talk Shop" resolves to a fixed AP cost of 3 in reference data.
const ABILITY_TALK_SHOP = 'talk-shop'

/** Each Compact's and Mini's chips' text: a cost is the book's pointy box, "3 AP". */
const costChips = () =>
  Array.from(document.querySelectorAll('.su-entity-mini__chips, .su-entity-compact__head'))
    .map(g => g.textContent ?? '')
    .join(' ')

function makePilot(overrides: Partial<Pilot> = {}): Pilot {
  return {
    id: 'pilot-ab-1',
    schemaVersion: 1,
    name: 'Yara Voss',
    callsign: 'Ghost',
    classRef: 'scavenger',
    abilities: [ABILITY_TALK_SHOP],
    equipment: [],
    motto: '',
    keepsake: '',
    appearance: '',
    background: '',
    conditions: [],
    currentHP: 10,
    currentAP: 5,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

function makeStubStore(pilot: Pilot, update?: ReturnType<typeof mock>) {
  return makeSingleUnitStore('pilot', pilot, { update })
}

describe('PilotSheet — ability AP cost (Slice D)', () => {
  test("displays the ability AP cost on the ability's Compact", () => {
    render(<PilotSheet pilot={makePilot()} store={makeStubStore(makePilot())} />)
    // The cost comes from the Compact's own cost chip ("3 AP"), not from a
    // sheet-added "AP Cost" pair, which printed a bare em-dash for
    // variable-cost abilities where the Mini says "X AP".
    expect(costChips()).toContain('3 AP')
    expect(screen.queryByText('AP Cost')).toBeNull()
  })
})

describe('PilotSheet — the trees of the class', () => {
  const trees = (classRef: string, abilities: string[] = []) => {
    const pilot = makePilot({ classRef, abilities })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)
    return (name: string) => screen.queryAllByText(name).length > 0
  }

  test('a Hybrid sees its own tree and the two it borrows before its first pick', () => {
    const shown = trees('fabricator')
    for (const tree of ['Fabricator', 'Forging', 'Electronics']) expect(shown(tree)).toBe(true)
    // A Legendary tree shows once taken from; the old Core trees are closed.
    expect(shown('Legendary Fabricator')).toBe(false)
    expect(shown('Mech-Tech')).toBe(false)
  })
})

describe('PilotSheet — spend AP (Slice D)', () => {
  test('spending AP decrements currentAP by the cost', async () => {
    const pilot = makePilot({ currentAP: 5 })
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)
    expandCards()

    await choose('Talk Shop', /spend 3 ap/i)

    // 5 - 3 = 2
    expect(updateSpy).toHaveBeenCalledWith('pilot', pilot.id, { currentAP: 2 }, LIVE_SHEET_MANUAL)
  })

  test('spend clamps currentAP at 0 (never negative)', async () => {
    // Exactly enough: cost 3, AP 3 → 0
    const pilot = makePilot({ currentAP: 3 })
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)
    expandCards()

    await choose('Talk Shop', /spend 3 ap/i)

    expect(updateSpy).toHaveBeenCalledWith('pilot', pilot.id, { currentAP: 0 }, LIVE_SHEET_MANUAL)
  })

  test('spend button is disabled when AP is insufficient', async () => {
    const pilot = makePilot({ currentAP: 2 }) // cost is 3
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)
    expandCards()

    await choose('Talk Shop', /spend 3 ap/i)
    expect(updateSpy).not.toHaveBeenCalled()
  })

  test("an ability's controls are one ⋯ in its Mini's chip group (C8)", () => {
    const pilot = makePilot()
    render(
      <PilotSheet
        pilot={pilot}
        store={makeStubStore(
          pilot,
          mock(async () => pilot)
        )}
      />
    )
    expandCards()

    const more = screen.getByRole('button', { name: 'More for Talk Shop' })
    expect(more.closest('[data-chip-group]')).toBeTruthy()
  })
})

describe('PilotSheet — used/recharge toggle (Slice D)', () => {
  test('marking used persists the ability slug to usedAbilities', async () => {
    const pilot = makePilot()
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)
    expandCards()

    await choose('Talk Shop', 'Mark used')

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      pilot.id,
      {
        usedAbilities: [ABILITY_TALK_SHOP]
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('recharging removes the slug from usedAbilities', async () => {
    const pilot = makePilot({ usedAbilities: [ABILITY_TALK_SHOP] })
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)
    expandCards()

    // Seeded as used → button recharges
    await choose('Talk Shop', 'Recharge')

    expect(updateSpy).toHaveBeenCalledWith(
      'pilot',
      pilot.id,
      {
        usedAbilities: []
      },
      LIVE_SHEET_MANUAL
    )
  })
})

describe('PilotSheet — abilities readOnly (Slice D)', () => {
  test('no spend / toggle buttons when readOnly', () => {
    const pilot = makePilot({ usedAbilities: [ABILITY_TALK_SHOP] })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly />)
    expandCards()

    expect(screen.queryByRole('button', { name: /^More for / })).toBeNull()
    // Its Mini on the track carries its cost and a static Used stamp.
    const line = abilityLine('Talk Shop')
    expect(line.textContent).toContain('3 AP')
    expect(within(line).getByText('Used')).toBeTruthy()
  })
})

/** The Generic Abilities, a section of cards. */
function genericCards(): HTMLElement {
  const section = [...document.querySelectorAll<HTMLElement>('.su-rule-cards')].find(each =>
    each.querySelector('.su-rule-head')?.textContent?.includes('Generic Abilities')
  )
  if (!section) throw new Error('no Generic Abilities')
  return section
}

/** The class's trees: each on its track, the trees side by side. */
const treesOf = (): HTMLElement => {
  const trees = document.querySelector<HTMLElement>('.su-pilot-trees')
  if (!trees) throw new Error('no pilot trees')
  return trees
}

/** Each tree's section, under the slab naming it. */
const treeSections = (): HTMLElement[] => [
  ...treesOf().querySelectorAll<HTMLElement>(':scope > section')
]

/** A tree's name, its slab's. */
const treeTitle = (section: HTMLElement) =>
  section.querySelector('.su-slab-section__head > :first-child')?.textContent ?? ''

/** An ability's place on its track, by its name. */
const abilityLine = (name: string): HTMLElement => {
  const line = [...document.querySelectorAll<HTMLElement>('.su-ability-track__tier')].find(tier =>
    tier.querySelector('.su-entity-mini__name')?.textContent?.startsWith(name)
  )
  if (!line) throw new Error(`no ${name} on a track`)
  return line
}

describe('PilotSheet — one form in Read and Edit: the trees on their tracks, the Generic its cards', () => {
  for (const readOnly of [true, false]) {
    const mode = readOnly ? 'Read' : 'Edit'
    test(`${mode}: each class tree a track of Minis; the Generic abilities cards`, () => {
      const pilot = makePilot({ abilities: ['mech-acquisition', 'tip-top-shape'] })
      render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly={readOnly} />)

      expect(treesOf().dataset.form).toBe('track')
      const tiers = [...treesOf().querySelectorAll('.su-ability-track__tier')]
      expect(tiers.length).toBeGreaterThan(0)
      for (const tier of tiers) {
        expect(tier.tagName).toBe('LI')
        expect(tier.querySelector('.su-entity-mini')).toBeTruthy()
      }
      const generic = genericCards()
      expect(generic.querySelector('[data-form="cards"]')).toBeTruthy()
      // The Generic tree is never one of the class's trees.
      expect(treesOf().contains(generic)).toBe(false)
    })
  }
})

describe('PilotSheet — the Generic tree is intrinsic', () => {
  test('a pilot with no stored abilities still has the Generic abilities', () => {
    const pilot = makePilot({ abilities: [] })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)

    // Never stored, never picked: every pilot carries the whole tree, in its
    // own cards under the trees the pilot chose, which say none are learned.
    const names = Array.from(genericCards().querySelectorAll('.su-rule-card__name')).map(
      n => n.textContent ?? ''
    )
    for (const name of ['Repair', 'Area Salvage', 'Mech Salvage', 'Patch Up']) {
      expect(names.some(n => n.startsWith(name))).toBe(true)
    }
    expect(screen.getByText('No abilities learned yet.')).toBeTruthy()
    // …with the same live-play menu as any other ability.
    expect(screen.getByRole('button', { name: 'More for Repair' })).toBeTruthy()
  })

  test('a stored ability prints beside the Generic tree, not instead of it', () => {
    const pilot = makePilot()
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)
    expect(screen.getByRole('button', { name: 'More for Repair' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'More for Talk Shop' })).toBeTruthy()
  })
})

/** The taken tree abilities' names, tree by tree, each tree's in its order. */
const treeAbilityNames = () =>
  Array.from(
    treesOf().querySelectorAll(
      '.su-ability-track__tier > :not(.su-pilot-ability--unlearned) .su-entity-mini__name'
    )
  ).map(name => name.textContent ?? '')

describe('PilotSheet — the tree abilities, tree by tree', () => {
  test("only the Abilities taken, each a contentful Mini, in its tree's order", () => {
    const pilot = makePilot({ abilities: ['mech-acquisition', 'engineering-expertise'] })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)

    // In the tree's order, not the order stored; Talk Shop (tier 2) is not taken.
    const names = treeAbilityNames()
    expect(names).toHaveLength(2)
    expect(names[0]).toContain('Engineering Expertise')
    expect(names[1]).toContain('Mech Acquisition')
    // Each its head and then its text.
    expect(
      treesOf().querySelectorAll('.su-entity-mini[data-contentful] .su-entity-mini__body')
    ).toHaveLength(2)
    // The Generic tree is its own grid, never in this one.
    expect(names.some(name => name.startsWith('Repair'))).toBe(false)
  })

  test('trees run Core, then Advanced, then Legendary', () => {
    const pilot = makePilot({
      abilities: ['tip-top-shape', 'union-engineer', 'mass-field-maintenance', 'talk-shop']
    })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)

    const names = treeAbilityNames()
    const at = (name: string) => names.findIndex(n => n.startsWith(name))
    expect(names).toHaveLength(4)
    // The trees in the sheet's order (Mechanical Knowledge, Mech-Tech,
    // Advanced Engineer, Legendary Engineer), one ability from each.
    expect(at('Talk Shop')).toBe(0)
    expect(at('Mass Field Maintenance')).toBe(1)
    expect(at('Union Engineer')).toBe(2)
    expect(at('Tip Top Shape')).toBe(3)
  })

  test('the trees the pilot has taken an Ability from come first', () => {
    // Driftwood's: a Salvager, Squeeze It In from Salvaging, the class's
    // seventh Core tree; every other tree untaken, in its own order after.
    const pilot = makePilot({ classRef: 'salvager', abilities: ['squeeze-it-in'] })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly />)

    const trees = treeSections().map(treeTitle)
    expect(trees.length).toBeGreaterThan(2)
    expect(trees[0]).toBe('Salvaging')
    expect(trees[1]).toBe('Mechanical Knowledge')
  })

  test("each tree's name is an h3 under the Abilities group's h2", () => {
    const pilot = makePilot({ abilities: ['mech-acquisition'] })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly />)

    const group = screen.getByRole('heading', { level: 2, name: 'Abilities' })
    const sections = treeSections()
    expect(sections.length).toBeGreaterThan(0)
    for (const section of sections) {
      const title = within(section).getAllByRole('heading', { level: 3 })[0]
      expect(title?.textContent).toBe(treeTitle(section))
      expect(group.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  test("Edit puts each ability's controls in its Mini's chip group", async () => {
    const pilot = makePilot({ currentAP: 5 })
    const updateSpy = mock(async () => pilot)
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot, updateSpy)} />)

    const more = within(treesOf()).getByRole('button', { name: 'More for Talk Shop' })
    expect(more.closest('[data-chip-group]')).toBeTruthy()
    await choose('Talk Shop', /spend 3 ap/i)
    expect(updateSpy).toHaveBeenCalledWith('pilot', pilot.id, { currentAP: 2 }, LIVE_SHEET_MANUAL)
  })
})

describe('PilotSheet — the class art stands in for a portrait', () => {
  test('a pilot with no photo opens on their class art', () => {
    const pilot = makePilot({ classRef: 'hacker' })
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly />)
    const art = screen.getByRole<HTMLImageElement>('img', { name: 'Hacker artwork' })
    expect(art.src).toContain('/cutouts/classes/hacker.webp')
  })
})

describe("PilotSheet — a read-only sheet's Minis open their entity", () => {
  test('clicking an ability Mini opens its Page (the detail dialog)', () => {
    const pilot = makePilot()
    const openPage = mock((_ref: unknown) => {})
    render(
      <EntitySurfaceProvider value={{ openPage }}>
        <PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly />
      </EntitySurfaceProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Talk Shop' }))
    expect(openPage).toHaveBeenCalledTimes(1)
    expect(openPage.mock.calls[0]?.[0]).toMatchObject({
      schemaName: 'abilities',
      name: 'Talk Shop'
    })
  })
})

describe("PilotSheet — a hybrid's Add Abilities offers its origin's trees", () => {
  // Ranger is reached from Scout or Soldier; with no recorded origin both
  // contribute. Survey Drone is Scout's Recon tree, which Ranger itself lacks.
  const RANGER_ID = '4570fb02-10c4-4f53-8575-e54bd08d47d3'

  async function offered(pilot: Pilot) {
    render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Manage abilities$/i }))
    })
    return within(screen.getByRole('dialog'))
  }

  test('a Ranger with no recorded origin is offered Survey Drone', async () => {
    const dialog = await offered(makePilot({ classRef: RANGER_ID, abilities: [] }))
    expect(dialog.queryAllByRole('button', { name: /^Survey Drone$/ })).not.toHaveLength(0)
  })
})

describe("PilotSheet — the class's own trees", () => {
  for (const readOnly of [true, false]) {
    test(`a Core class shows its Core trees whole, the rest Not learned, never its Advanced tree (${readOnly ? 'Read' : 'Edit'})`, () => {
      const pilot = makePilot({ classRef: 'Engineer', abilities: ['talk-shop'] })
      render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly={readOnly} />)
      const tiers = [...treesOf().querySelectorAll<HTMLElement>('.su-ability-track__tier')]
      const names = tiers.map(
        tier => tier.querySelector('.su-entity-mini__name, .su-unlearned__name')?.textContent ?? ''
      )
      // Its Core trees whole: Talk Shop's tree-mates are there, marked.
      expect(names.some(n => n.includes('Engineering Expertise'))).toBe(true)
      expect(names.some(n => n.includes('Union Engineer'))).toBe(false)
      const rest = tiers.filter(tier => tier.querySelector('.su-unlearned'))
      expect(rest.length).toBe(names.length - 1)
      for (const tier of rest) expect(tier.textContent).toContain('Not learned')
      // Each tree its own track, side by side.
      expect(treeSections().length).toBeGreaterThan(1)
    })
  }
})

describe('PilotSheet — a taken ability reads its full rules', () => {
  for (const readOnly of [true, false]) {
    test(`Talk Shop taken reads its rules; its untaken tree-mates their head alone, without controls (${readOnly ? 'Read' : 'Edit'})`, () => {
      const pilot = makePilot({ classRef: 'Engineer', abilities: ['talk-shop'] })
      render(<PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly={readOnly} />)
      const talkShop = abilityLine('Talk Shop')
      expect(talkShop.querySelector('.su-entity-mini[data-contentful]')).toBeTruthy()
      expect(talkShop.querySelector('.su-unlearned')).toBeNull()
      const untaken = [...treesOf().querySelectorAll<HTMLElement>('.su-unlearned')]
      expect(untaken.length).toBeGreaterThan(0)
      for (const line of untaken) {
        expect(line.querySelector('.su-entity-mini')).toBeNull()
        expect(line.querySelector('button')).toBeNull()
      }
    })
  }
})

describe('PilotSheet — Learn an Ability beside Training Points', () => {
  const learn = () => screen.queryByRole('button', { name: 'Learn an Ability' })
  const sheet = (tp: number, live = true) => {
    const pilot = makePilot({ trainingPoints: tp })
    render(
      <EntitySurfaceProvider value={{}}>
        <PilotSheet pilot={pilot} store={makeStubStore(pilot)} readOnly live={live} />
      </EntitySurfaceProvider>
    )
  }

  test('with points to spend, Read opens the picker that spends them', async () => {
    sheet(2)
    await act(async () => {
      fireEvent.click(learn() as HTMLElement)
    })
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  test('it is off with none to spend', () => {
    sheet(0)
    expect((learn() as HTMLButtonElement).disabled).toBe(true)
  })

  test('it is not offered on a sheet the viewer cannot write', () => {
    sheet(2, false)
    expect(learn()).toBeNull()
  })
})
