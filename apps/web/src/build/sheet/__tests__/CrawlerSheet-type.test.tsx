import { makeSingleUnitStore } from '../../../components/__tests__/mockEntityStore'
import type { UnitsStore } from '../../../replica/units'
/**
 * Crawler type + special NPC tests, on the dashboard in Edit (the type's
 * group in its side column).
 *
 * When `crawler.type` is set, the type's group renders its special ability
 * and its special NPC a Mini (`CrewLeadMini`), as a bay's crew lead. Keepsake/Motto persist
 * through the type NPC's SRD freeform choices into bayChoices keyed by the
 * type ref; structured name/HP/description persist into the `typeNpc` field.
 *
 * Covers: type + ability card presence, the special NPC, the Augmented edge
 * (hitPoints:0 → no HP block), and untyped legacy crawlers (no cards, no
 * crash).
 *
 * Uses a patched Crawlers.all + the store-injection seam. NO mock.module().
 */

import { afterEach, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { RefCrawler } from 'salvageunion-reference'
import { patchModelRows } from '../../../../test/patchModel'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { LIVE_SHEET_MANUAL } from '../../../replica/provenance'
import { CrawlerSheet } from '../CrawlerSheet'

/** Open every crew lead's Details: in Edit a crew lead starts collapsed, its fields behind it. */
function openCrewDetails() {
  for (const toggle of screen.queryAllByRole('button', { name: /^Edit .* crew details$/ })) {
    fireEvent.click(toggle)
  }
}

// ---------------------------------------------------------------------------
// Patched crawler-type catalog
// ---------------------------------------------------------------------------

/** The stored type refs: the slugs of the mock rows' names. */
const BATTLE_REF = 'battle'
const BATTLE_KEEPSAKE_ID = 'battle-keepsake-1'
const BATTLE_MOTTO_ID = 'battle-motto-1'

const AUGMENTED_REF = 'augmented'

const MOCK_TYPES: Array<RefCrawler & { schemaName: string }> = [
  {
    id: 'battle-type',
    name: 'Battle',
    schemaName: 'crawlers',
    source: 'Salvage Union Workshop Manual',
    page: 1,
    blackMarket: false,
    actions: ['Improved Armour and Armaments'],
    content: [{ type: 'paragraph', value: 'Bristles with armour and armaments.' }],
    npc: {
      position: 'Grizzled Veteran',
      hitPoints: 10,
      choices: [
        { id: 'battle-name-1', name: 'Name' },
        { id: BATTLE_KEEPSAKE_ID, name: 'Keepsake' },
        { id: BATTLE_MOTTO_ID, name: 'Motto' }
      ]
    }
  },
  {
    id: 'augmented-type',
    name: 'Augmented',
    schemaName: 'crawlers',
    source: 'Salvage Union Workshop Manual',
    page: 1,
    blackMarket: false,
    actions: ['Crawler Wide Augments'],
    content: [{ type: 'paragraph', value: 'Nearly everyone is augmented.' }],
    npc: {
      position: 'Union Crawler A.I.',
      hitPoints: 0,
      choices: [
        { id: 'aug-name-1', name: 'Name' },
        { id: 'aug-desc-1', name: 'Description' }
      ]
    }
  }
]

async function patchCrawlers(): Promise<() => void> {
  const { SalvageUnionReference } = await import('salvageunion-reference')
  return patchModelRows(SalvageUnionReference.Crawlers, MOCK_TYPES)
}

// ---------------------------------------------------------------------------
// Store stub
// ---------------------------------------------------------------------------

function makeStubStore(crawler: Crawler, update?: ReturnType<typeof mock>): UnitsStore {
  return makeSingleUnitStore('crawler', crawler, { update })
}

function makeCrawler(overrides?: Partial<Crawler>): Crawler {
  return {
    id: 'crawler-type-1',
    schemaVersion: 1,
    name: 'War Wagon',
    techLevel: 2,
    systems: [],
    currentSP: 20,
    crawlerBays: [],
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** Render the crawler's sheet in Edit. */
function renderIdentity(crawler: Crawler, store: UnitsStore) {
  return render(<CrawlerSheet crawler={crawler} store={store} />)
}

describe('CrawlerSheet — the type and its special NPC', () => {
  let restore: () => void
  afterEach(() => {
    restore?.()
  })

  test('renders the special-ability card, the type card and its special NPC', async () => {
    restore = await patchCrawlers()
    const crawler = makeCrawler({ type: BATTLE_REF, typeNpc: { npcName: 'Vex', npcCurrentHP: 8 } })
    renderIdentity(crawler, makeStubStore(crawler))

    // The type's special ability renders as its own compact entity card.
    expect(screen.getByText('Improved Armour and Armaments')).toBeTruthy()

    // A Mini, as a bay's crew lead: its name heads it. With nothing of its
    // own written yet it is header-only, its HP a chip.
    const inset = screen.getByLabelText('Battle crew lead')
    expect(inset.querySelector('.su-entity-mini')).not.toBeNull()
    expect(inset.textContent).toContain('HP')
    expect(inset.querySelector('.su-entity-mini__name')?.textContent).toContain('Vex')
    expect(within(inset).getAllByText('Grizzled Veteran').length).toBeGreaterThan(0)
  })

  test('renders the type NPC Keepsake/Motto from bayChoices keyed by the type ref', async () => {
    restore = await patchCrawlers()
    const crawler = makeCrawler({
      type: BATTLE_REF,
      typeNpc: { npcName: 'Vex' },
      bayChoices: {
        [BATTLE_REF]: { [BATTLE_KEEPSAKE_ID]: ['A dog tag'], [BATTLE_MOTTO_ID]: ['No retreat'] }
      }
    })
    renderIdentity(crawler, makeStubStore(crawler))

    const inset = screen.getByLabelText('Battle crew lead')
    expect(within(inset).getByText('A dog tag')).toBeTruthy()
    expect(within(inset).getByText('No retreat')).toBeTruthy()
  })

  test('editing the type NPC motto persists into bayChoices via store.update', async () => {
    restore = await patchCrawlers()
    const update = mock(async () => makeCrawler())
    const crawler = makeCrawler({ type: BATTLE_REF, typeNpc: { npcName: 'Vex' } })
    renderIdentity(crawler, makeStubStore(crawler, update))
    openCrewDetails()

    const field = screen.getByLabelText('Edit battle crew motto')
    await act(async () => {
      fireEvent.click(field)
    })
    const input = screen.getByLabelText('Edit battle crew motto')
    await act(async () => {
      fireEvent.change(input, { target: { value: 'No retreat' } })
      fireEvent.blur(input)
    })

    expect(update).toHaveBeenCalledWith(
      'crawler',
      crawler.id,
      {
        bayChoices: { [BATTLE_REF]: { [BATTLE_MOTTO_ID]: ['No retreat'] } }
      },
      LIVE_SHEET_MANUAL
    )
  })

  test('naming the type NPC keeps what was already written about them', async () => {
    restore = await patchCrawlers()
    const update = mock(async () => makeCrawler())
    const crawler = makeCrawler({ type: BATTLE_REF, typeNpc: { npcName: 'Vex', npcCurrentHP: 8 } })
    renderIdentity(crawler, makeStubStore(crawler, update))
    openCrewDetails()

    const field = screen.getByLabelText('Edit battle crew name')
    await act(async () => {
      fireEvent.click(field)
    })
    const input = screen.getByLabelText('Edit battle crew name')
    await act(async () => {
      fireEvent.change(input, { target: { value: 'Mara Vex' } })
      fireEvent.blur(input)
    })

    expect(update).toHaveBeenCalledWith(
      'crawler',
      crawler.id,
      { typeNpc: { npcName: 'Mara Vex', npcCurrentHP: 8 } },
      LIVE_SHEET_MANUAL
    )
  })

  test('Augmented edge: hitPoints:0 NPC renders no HP block', async () => {
    restore = await patchCrawlers()
    const crawler = makeCrawler({ type: AUGMENTED_REF, typeNpc: { npcName: 'Oracle' } })
    renderIdentity(crawler, makeStubStore(crawler))

    const inset = screen.getByLabelText('Augmented crew lead')
    expect(inset.querySelector('.su-entity-mini__name')?.textContent).toContain('Oracle')
    // No HP pips when maxHp is 0.
    expect(inset.querySelectorAll('[data-pip]').length).toBe(0)
    // Augmented's A.I. carries no Keepsake/Motto choice.
    expect(screen.queryByLabelText('Edit augmented crew keepsake')).toBeNull()
    expect(screen.queryByLabelText('Edit augmented crew motto')).toBeNull()
  })

  test('untyped legacy crawler: no type/ability cards, no crash', async () => {
    restore = await patchCrawlers()
    const crawler = makeCrawler() // no `type`
    renderIdentity(crawler, makeStubStore(crawler))

    expect(screen.queryByText('Improved Armour and Armaments')).toBeNull()
    expect(screen.queryByLabelText('Battle crew lead')).toBeNull()
    // The identity fields still render (Type shows its empty placeholder).
    expect(screen.getByLabelText('Crawler identity')).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------
// Schema legacy tolerance
// ---------------------------------------------------------------------------

describe('CrawlerSchema — type/typeNpc legacy tolerance', () => {
  test('a legacy crawler (no type/typeNpc) still validates', async () => {
    const { CrawlerSchema } = await import('game-domain/schemas/crawler')
    const legacy = makeCrawler({ techLevel: 3 })
    const result = CrawlerSchema.safeParse(legacy)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.type).toBeUndefined()
      expect(result.data.typeNpc).toBeUndefined()
    }
  })

  test('round-trips type + typeNpc when present', async () => {
    const { CrawlerSchema } = await import('game-domain/schemas/crawler')
    const typed = makeCrawler({
      type: BATTLE_REF,
      typeNpc: { npcName: 'Vex', npcCurrentHP: 8, condition: 'intact' }
    })
    const result = CrawlerSchema.safeParse(typed)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.type).toBe(BATTLE_REF)
      expect(result.data.typeNpc).toEqual({ npcName: 'Vex', npcCurrentHP: 8, condition: 'intact' })
    }
  })
})
