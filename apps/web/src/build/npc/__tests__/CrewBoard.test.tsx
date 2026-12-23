/**
 * Crawler crew (ADR-044): design a bay's NPC, save and
 * assign it, unassign it to fall back to the book's line, and the read-only
 * board for anyone who may not write the crawler (D7).
 */

import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { crawlerFixture } from '../../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import type { SyncState } from '../../../replica/syncContext'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()
afterAll(() => serverMocks.restore())

const { SyncContext } = await import('../../../replica/syncContext')
const { useUnits } = await import('../../../replica/units')
const { CrewBoard } = await import('../CrewBoard')

withSignedInBackend()

const CONNECTED: SyncState = {
  status: 'live',
  canWrite: true,
  outdated: false
}

/** A shelf crawler: its Med Bay's book crew already named inline. */
const SHELF_CRAWLER = crawlerFixture({
  id: 'c1',
  name: '#430 Tenacity',
  gameId: null,
  type: 'augmented',
  crawlerBays: [
    { bayRef: 'command-bay' },
    { bayRef: 'med-bay', npcName: 'Old Mags', npcCurrentHP: 3 }
  ]
})

function Board({ crawlerId, initialSlot }: { crawlerId: string; initialSlot?: string }) {
  const [slot, setSlot] = useState(initialSlot)
  return (
    <CrewBoard
      crawlerId={crawlerId}
      slot={slot}
      madeBy="alxjrvs"
      onSelect={next => setSlot(next.slot)}
    />
  )
}

async function renderBoard(crawlerId: string, initialSlot?: string) {
  await act(async () => {
    render(
      <SyncContext.Provider value={CONNECTED}>
        <Board crawlerId={crawlerId} initialSlot={initialSlot} />
      </SyncContext.Provider>
    )
  })
}

beforeEach(() => {
  useUnits.setState({
    crawlers: [SHELF_CRAWLER],
    npcs: [],
    softLinks: [],
    hydrated: { pilots: true, mechs: true, crawlers: true, npcs: true, softLinks: true }
  })
  setQueryAnswers({ 'games.listMine': [] })
})

describe('the slots', () => {
  test('the type first, then one per bay, each keeping the book’s line', async () => {
    await renderBoard('c1')
    // Each slot is a Compact in select status: picking it opens the slot.
    expect(screen.getByRole('radio', { name: 'Type · Augmented: Union Crawler A.I.' })).toBeTruthy()
    // Beside the open slot each row names its slot, and who fills it stands in a line under it.
    expect(screen.getByText('Old Mags').closest('li')?.textContent).toContain('Med Bay')
  })
})

describe('design, assign, unassign', () => {
  test('the book’s line comes back exactly as it was', async () => {
    const before = JSON.stringify(useUnits.getState().crawlers[0])
    await renderBoard('c1')

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Med Bay: Doc' }))
    })
    // Position and HP are the slot's; the form is the book's four choices.
    expect(screen.getByText(/position Doc, 4 Hit Points/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Roll Keepsake/ })).toBeNull()
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Doc Ambrose' } })
      fireEvent.change(screen.getByLabelText(/Keepsake/), {
        target: { value: 'A dented tin of boiled sweets' }
      })
    })
    expect(screen.getAllByText('Crawler crew · Med Bay').length).toBeGreaterThan(0)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save and assign to Med Bay' }))
    })
    await waitFor(() => expect(useUnits.getState().softLinks).toHaveLength(1))

    const [npc] = useUnits.getState().npcs
    expect(npc).toMatchObject({
      name: 'Doc Ambrose',
      position: 'Doc',
      hitPoints: 4,
      keepsake: 'A dented tin of boiled sweets',
      gameId: null
    })
    expect(useUnits.getState().softLinks[0]).toMatchObject({
      type: 'npc-to-crawler',
      from: { type: 'npc', id: npc?.id },
      to: { type: 'crawler', id: 'c1' },
      slot: { kind: 'bay', bayRef: 'med-bay' }
    })
    // Linking wrote nothing to the crawler.
    expect(JSON.stringify(useUnits.getState().crawlers[0])).toBe(before)

    // The slot now shows the NPC, dashed and stamped.
    expect(screen.getByRole('radio', { name: 'Med Bay: Doc Ambrose' })).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Med Bay: Doc Ambrose' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Unassign Doc Ambrose from Med Bay' }))
    })
    await waitFor(() => expect(useUnits.getState().softLinks).toHaveLength(0))

    // The NPC survives, and the bay is back to the book's line, byte for byte.
    expect(useUnits.getState().npcs).toHaveLength(1)
    expect(JSON.stringify(useUnits.getState().crawlers[0])).toBe(before)
    // The slot closes in the write's success callback, a tick after the store empties.
    await waitFor(() => expect(screen.getByText('Old Mags')).toBeTruthy())
  })

  test('the Augmented A.I. rolls its personality, because its data has a table (D1)', async () => {
    await renderBoard('c1', 'type')
    expect(
      screen.getByRole('button', { name: 'Roll A.I. Personality on the A.I. Personality table' })
    ).toBeTruthy()
  })
})

describe('only whoever may write the crawler assigns its crew (D7)', () => {
  test('a player sees a Campaign crawler read-only, and is told why', async () => {
    useUnits.setState({ crawlers: [{ ...SHELF_CRAWLER, gameId: 'g1' }] })
    setQueryAnswers({
      'games.listMine': [{ _id: 'g1', name: 'Tenacity', tableRunner: false }],
      'games.listing': {
        pilots: [],
        mechs: [],
        crawlers: [],
        npcs: [],
        softLinks: [],
        primaryCrawlerId: null
      }
    })
    await renderBoard('c1')
    expect(screen.queryByRole('button', { name: 'Design Med Bay crew' })).toBeNull()
    expect(screen.getByText(/Only the Mediator assigns crawler crew/)).toBeTruthy()
  })
})

describe('where the page is one column the slot opens in a modal (§5)', () => {
  /** A phone viewport: the designer's wide query does not match. */
  function onPhone() {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined
    })) as unknown as typeof window.matchMedia
    return () => {
      window.matchMedia = original
    }
  }

  test('turning the tablet keeps what was typed', async () => {
    const original = window.matchMedia
    let beside = true
    const turned = new Set<() => void>()
    window.matchMedia = ((query: string) => ({
      get matches() {
        return beside
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => turned.add(listener),
      removeEventListener: (_: string, listener: () => void) => turned.delete(listener)
    })) as unknown as typeof window.matchMedia
    try {
      await renderBoard('c1', 'med-bay')
      await act(async () => {
        fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Doc Marrow' } })
      })
      await act(async () => {
        beside = false
        for (const listener of [...turned]) listener()
      })
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByLabelText<HTMLInputElement>(/Name/).value).toBe('Doc Marrow')
    } finally {
      window.matchMedia = original
    }
  })

  test('the modal names the slot once, and its body carries its own gutter', async () => {
    const restore = onPhone()
    try {
      await renderBoard('c1', 'med-bay')
      const dialog = await screen.findByRole('dialog')
      // The modal title is the only heading naming the slot: the panel drops its own.
      expect(within(dialog).getAllByRole('heading', { name: 'Med Bay · the Doc' })).toHaveLength(1)
      // ModalShell's Card body adds no padding, so the panel's wrapper does.
      const intro = within(dialog).getByText(/position Doc, 4 Hit Points/)
      expect(intro.parentElement?.style.padding).not.toBe('')
    } finally {
      restore()
    }
  })

  test('on a wide screen the panel keeps its own heading', async () => {
    await renderBoard('c1', 'med-bay')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByRole('heading', { name: 'Med Bay · the Doc' })).toHaveLength(1)
  })
})
