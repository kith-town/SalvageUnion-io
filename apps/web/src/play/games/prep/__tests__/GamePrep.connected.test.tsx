/**
 * A Game's Prep (`/campaigns/<gameId>/prep`, ADR-067 §3-4): who may open it, the
 * Game's encounters in their planned order with the moves that reorder them,
 * taking one in from the Mediator's Kit and out again, the NPCs designed for
 * the Game, and the plan (notes and dated sessions) saved to the Game's room.
 *
 * Reads are answered by name (`serverMock.ts`); `plan.set` is recorded.
 * Rendered without a router, so `useGo` falls back to `location.assign`.
 */

import { afterAll, afterEach, beforeEach, describe, expect, jest, spyOn, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Encounter } from 'game-domain/schemas/encounter'
import type { GamePlan } from 'game-domain/schemas/gamePlan'
import { npcFixture } from '../../../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../../../components/__tests__/serverMock'
import { withSignedInBackend } from '../../../../replica/__tests__/signedInBackend'

const saves: GamePlan[] = []
let saveError: unknown = null
/** The plan another screen kept first: the next save is refused with it. */
let keptFirst: GamePlan | null = null
const replaces: (number[] | undefined)[] = []
/** What each save went as. */
const saveIds: string[] = []
/** The same, of every save asked for, answered or not. */
const asked: string[] = []
/** The room's answers wait for this. */
let answering: Promise<void> | null = null
let onSave: ((gameId: string) => void) | null = null

const serverMocks = await installServerMocks({
  call: async (name, args) => {
    if (name !== 'plan.set') return undefined
    asked.push((args as { saveId: string }).saveId)
    if (answering !== null) await answering
    if (saveError !== null) throw saveError
    const { plan, was, saveId } = args as { plan: GamePlan; was?: number[]; saveId: string }
    replaces.push(was)
    saveIds.push(saveId)
    onSave?.((args as { gameId: string }).gameId)
    if (keptFirst !== null && !was?.includes(planVersion(keptFirst))) return keptFirst
    saves.push(plan)
    return null
  }
})
afterAll(() => {
  serverMocks.restore()
  forgetPlans()
  localStorage.removeItem('su:plans-forgotten')
})

const { planVersion } = await import('../../../../lib/games/planVersion')
const { ToasterMount } = await import('../../../../components/index')
const { SESSION_KEY } = await import('../../../../lib/auth/storedSession')
const { forgetPlans } = await import('../../../../replica/planDesk')
const { SyncContext } = await import('../../../../replica/syncContext')
const { resetStores } = await import('../../../../replica/__tests__/resetStores')
const { useEncounters } = await import('../../../../replica/collections')
const { useUnits } = await import('../../../../replica/units')
const { hydrateStores } = await import('../../../../components/__tests__/hydrateStores')
const { useSheetModeStore } = await import('../../../../build/sheet/sheetMode.model')
const { GamePrep } = await import('../GamePrep')
/** `usePlanDraft`'s rest before a save, which it keeps to itself (the rules-home gate). */
const PLAN_AUTOSAVE_MS = 800

withSignedInBackend()

const NOW = '2026-10-22T00:00:00.000Z'

function encounter(id: string, name: string, more: Partial<Encounter> = {}): Encounter {
  return {
    id,
    schemaVersion: 1,
    name,
    opposition: [],
    tables: [],
    notes: '',
    createdAt: NOW,
    updatedAt: NOW,
    ...more
  }
}

const GAME = { _id: 'g1', name: 'Rust Road', mediator: true, tableRunner: true }
const PLAN: GamePlan = {
  schemaVersion: 1,
  notes: 'The bridge is out.',
  sessions: [
    { id: 's-late', date: '2026-12-05', title: 'The Crusher', note: 'Kessler turns.' },
    { id: 's-early', date: '2026-11-28', note: '' }
  ]
}

let assigned: string[] = []
let assignSpy: ReturnType<typeof spyOn> | null = null

beforeEach(async () => {
  saves.length = 0
  saveError = null
  keptFirst = null
  replaces.length = 0
  saveIds.length = 0
  asked.length = 0
  answering = null
  onSave = null
  forgetPlans()
  localStorage.removeItem('su:plans-forgotten')
  assigned = []
  assignSpy = spyOn(window.location, 'assign').mockImplementation((to: string | URL) => {
    assigned.push(String(to))
  })
  resetStores()
  await hydrateStores()
  useSheetModeStore.setState({ editing: false })
  useEncounters.setState({
    encounters: [
      encounter('e-two', 'Ambush', { gameId: 'g1', order: 2, tables: ['Morale'] }),
      encounter('e-one', 'Toll Gate', { gameId: 'g1', order: 1 }),
      encounter('e-three', 'Crusher', { gameId: 'g1', order: 3 }),
      encounter('e-loose', 'Loose Raid'),
      encounter('e-loose-2', 'Loose Storm'),
      encounter('e-other', 'Elsewhere', { gameId: 'g2', order: 1 })
    ],
    hydrated: true
  } as never)
  setQueryAnswers({ 'games.get': GAME, 'plan.get': PLAN })
})

afterEach(() => {
  assignSpy?.mockRestore()
})

/** Render Prep; what it answers draws it again, with the reads as they are by then. */
async function renderPrep(canWrite = true, first = 'g1') {
  let gameId = first
  const page = () => (
    <SyncContext.Provider
      value={{ status: canWrite ? 'live' : 'offline', canWrite, outdated: false }}
    >
      <ToasterMount />
      <GamePrep gameId={gameId} />
    </SyncContext.Provider>
  )
  const { rerender } = await act(async () => render(page()))
  return (next = gameId) => {
    gameId = next
    return act(async () => rerender(page()))
  }
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el)
  })
}

/** Let queued writes and their re-renders land. */
async function settle(done: () => boolean): Promise<void> {
  for (let i = 0; i < 40 && !done(); i++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 5))
    })
  }
}

const stored = (id: string) => useEncounters.getState().get(id)
const encounterRows = () =>
  within(screen.getByRole('region', { name: /Encounters/ }))
    .getAllByRole('link')
    .map(a => a.textContent)

async function choose(encounterName: string, item: string) {
  await click(screen.getByRole('button', { name: `More for ${encounterName}` }))
  await click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }))
}

describe('who may open a Campaign’s Prep', () => {
  test('while the Campaign loads it waits, with the way back to the Campaign', async () => {
    setQueryAnswers({ 'games.get': undefined })
    await renderPrep()
    expect(screen.getByRole('heading', { level: 1, name: 'Prep' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to Campaign' }).getAttribute('href')).toBe(
      '/campaigns/g1?tab=table'
    )
    expect(screen.queryByRole('link', { name: 'Mediate' })).toBeNull()
    expect(screen.queryByText('Campaign notes')).toBeNull()
  })

  test('a member who does not run the table is sent back to the Campaign', async () => {
    setQueryAnswers({ 'games.get': { ...GAME, mediator: false, tableRunner: false } })
    await renderPrep()
    expect(screen.getByText(/A Campaign’s Prep is its Mediator’s/)).toBeTruthy()
    const back = screen.getAllByRole('link', { name: 'Back to Campaign' })
    expect(back.every(a => a.getAttribute('href') === '/campaigns/g1?tab=table')).toBe(true)
    expect(screen.queryByText('Campaign notes')).toBeNull()
  })

  test('a Campaign that is gone sends its reader back to Campaigns', async () => {
    setQueryAnswers({ 'games.get': null })
    await renderPrep()
    expect(screen.getByRole('link', { name: 'Back to Campaigns' }).getAttribute('href')).toBe(
      '/campaigns'
    )
  })

  test('its Mediator gets the page, named for the Campaign, with the door to Mediate', async () => {
    await renderPrep()
    expect(screen.getByRole('heading', { level: 1, name: 'Rust Road · Prep' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Mediate' }).getAttribute('href')).toBe(
      '/campaigns/g1/mediate'
    )
    expect(screen.getByRole('complementary', { name: 'The plan' })).toBeTruthy()
  })
})

describe('a Campaign’s encounters', () => {
  test('are this Campaign’s only, in their planned order', async () => {
    await renderPrep()
    expect(encounterRows()).toEqual(['Toll Gate', 'Ambush', 'Crusher'])
    expect(screen.queryByRole('link', { name: 'Elsewhere' })).toBeNull()
  })

  test('Move down swaps an encounter with the one after it', async () => {
    await renderPrep()
    await choose('Toll Gate', 'Move down')
    await settle(() => stored('e-one')?.order === 2)
    expect(stored('e-one')?.order).toBe(2)
    expect(stored('e-two')?.order).toBe(1)
    expect(stored('e-three')?.order).toBe(3)
    expect(encounterRows()).toEqual(['Ambush', 'Toll Gate', 'Crusher'])
  })

  test('Move up swaps it with the one before, and the ends offer no move past them', async () => {
    await renderPrep()
    await choose('Crusher', 'Move up')
    await settle(() => stored('e-three')?.order === 2)
    expect(encounterRows()).toEqual(['Toll Gate', 'Crusher', 'Ambush'])

    await click(screen.getByRole('button', { name: 'More for Toll Gate' }))
    const first = within(screen.getByRole('menu'))
    expect(first.getByRole('menuitem', { name: 'Move up' }).getAttribute('aria-disabled')).toBe(
      'true'
    )
  })

  // MD2-20: it went at once, with no word and no way back.
  test('Take out of this Campaign says so, and Undo puts it back in its place', async () => {
    await renderPrep()
    const before = encounterRows()
    await choose('Ambush', 'Take out of this Campaign')
    await settle(() => stored('e-two')?.gameId === undefined)
    expect(await screen.findByText('Took Ambush out of this Campaign.')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    })
    await settle(() => stored('e-two')?.gameId === 'g1')
    expect(encounterRows()).toEqual(before)
  })

  test('Take out of this Campaign returns one to the Kit, where it can be added back last', async () => {
    await renderPrep()
    await choose('Ambush', 'Take out of this Campaign')
    await settle(() => stored('e-two')?.gameId === undefined)
    expect(stored('e-two')?.gameId).toBeUndefined()
    expect(stored('e-two')?.order).toBeUndefined()
    expect(encounterRows()).toEqual(['Toll Gate', 'Crusher'])

    const kit = screen.getByLabelText('From your Mediator’s Kit') as HTMLSelectElement
    expect([...kit.options].map(o => o.textContent)).toEqual([
      'Ambush',
      'Loose Raid',
      'Loose Storm'
    ])
    await act(async () => {
      fireEvent.change(kit, { target: { value: 'e-loose-2' } })
    })
    await click(screen.getByRole('button', { name: 'Add to this Campaign' }))
    await settle(() => stored('e-loose-2')?.gameId === 'g1')
    expect(stored('e-loose-2')).toMatchObject({ gameId: 'g1', order: 4 })
    expect(encounterRows()).toEqual(['Toll Gate', 'Crusher', 'Loose Storm'])
    // The choice falls back to the first one still loose.
    expect((screen.getByLabelText('From your Mediator’s Kit') as HTMLSelectElement).value).toBe(
      'e-two'
    )
  })

  test('Open goes to the encounter, in Edit (r7 C13)', async () => {
    await renderPrep()
    await choose('Ambush', 'Open')
    expect(assigned).toEqual(['/encounters/e-two?edit=1'])
  })

  test('+ New encounter makes one for this Campaign, last, and opens it in Edit', async () => {
    await renderPrep()
    await click(screen.getByRole('button', { name: '+ New encounter' }))
    await settle(() => assigned.length > 0)
    const made = useEncounters.getState().encounters.find(e => !e.id.startsWith('e-')) as Encounter
    expect(made).toMatchObject({ gameId: 'g1', order: 4 })
    expect(assigned).toEqual([`/encounters/${made.id}`])
    expect(useSheetModeStore.getState().editing).toBe(true)
  })

  test('read-only, nothing is offered that would write', async () => {
    await renderPrep(false)
    expect(screen.queryByRole('button', { name: '+ New encounter' })).toBeNull()
    expect(screen.queryByLabelText('From your Mediator’s Kit')).toBeNull()
    await click(screen.getByRole('button', { name: 'More for Ambush' }))
    const menu = within(screen.getByRole('menu'))
    for (const name of ['Move up', 'Move down', 'Take out of this Campaign']) {
      expect(menu.getByRole('menuitem', { name }).getAttribute('aria-disabled')).toBe('true')
    }
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: '+ Add a session plan' })).toHaveProperty(
      'disabled',
      true
    )
  })
})

describe('a Campaign’s NPCs', () => {
  test('lists the NPCs designed for this Campaign, not another’s', async () => {
    await act(async () => {
      const store = useUnits.getState()
      await store.adopt(
        'npc',
        npcFixture({ id: 'n-here', name: 'Kessler', gameId: 'g1', position: 'Sergeant' })
      )
      await store.adopt('npc', npcFixture({ id: 'n-there', name: 'Voss', gameId: 'g2' }))
    })
    await renderPrep()
    const npcs = within(screen.getByRole('region', { name: /NPCs/ }))
    expect(npcs.getByRole('link', { name: /Kessler/ }).getAttribute('href')).toBe(
      '/npcs/n-here?edit=1'
    )
    expect(npcs.getByText('Sergeant')).toBeTruthy()
    expect(npcs.queryByText('Voss')).toBeNull()
    expect(npcs.getByRole('link', { name: '+ Design an NPC' }).getAttribute('href')).toBe(
      '/npcs/new?game=g1'
    )
  })
})

describe('the plan', () => {
  const sessionDays = () =>
    within(screen.getByRole('list', { name: 'Session plans' }))
      .getAllByLabelText('Day')
      .map(input => (input as HTMLInputElement).value)

  test('shows the kept notes and the sessions soonest first', async () => {
    await renderPrep()
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('The bridge is out.')
    expect(sessionDays()).toEqual(['2026-11-28', '2026-12-05'])
    expect(screen.getByRole('button', { name: 'Remove The Crusher' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove 2026-11-28' })).toBeTruthy()
  })

  test('while the plan loads the notes wait and no session can be added', async () => {
    setQueryAnswers({ 'games.get': GAME, 'plan.get': undefined })
    await renderPrep()
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: '+ Add a session plan' })).toHaveProperty(
      'disabled',
      true
    )
  })

  // MD4-03, LG4-17: the list is hand-kept, and says a group session never adds to it.
  test('the list is Session plans, and says a group session does not add one', async () => {
    setQueryAnswers({ 'games.get': GAME, 'plan.get': null })
    await renderPrep()
    expect(screen.getByRole('heading', { name: /Session plans/ })).toBeTruthy()
    expect(
      screen.getByText(
        'Notes for each time the table meets. Starting a group session does not add one.'
      )
    ).toBeTruthy()
  })

  // MD4-01: a note typed and not clicked out of was lost to a refresh.
  test('typing saves a moment after it stops, and says Saved by the field', async () => {
    await renderPrep()
    const notes = screen.getByLabelText('Notes')
    jest.useFakeTimers()
    try {
      await act(async () => {
        fireEvent.change(notes, { target: { value: 'The bridge' } })
      })
      await act(async () => {
        jest.advanceTimersByTime(PLAN_AUTOSAVE_MS - 1)
      })
      await act(async () => {
        fireEvent.change(notes, { target: { value: 'The bridge holds.' } })
      })
      await act(async () => {
        jest.advanceTimersByTime(PLAN_AUTOSAVE_MS - 1)
      })
      expect(saves).toEqual([])
      expect(screen.getByText('Saving…')).toBeTruthy()
      await act(async () => {
        jest.advanceTimersByTime(1)
      })
    } finally {
      jest.useRealTimers()
    }
    await settle(() => screen.queryByText('Saved') !== null)
    expect(saves).toEqual([{ ...PLAN, notes: 'The bridge holds.' }])
    expect(screen.getByText('Saved').getAttribute('role')).toBe('status')
  })

  test('leaving the field saves at once, and only once', async () => {
    await renderPrep()
    const notes = screen.getByLabelText('Notes')
    await act(async () => {
      fireEvent.change(notes, { target: { value: 'The bridge holds.' } })
    })
    expect(saves).toEqual([])
    await act(async () => {
      fireEvent.blur(notes)
    })
    await settle(() => saves.length > 0)
    await act(async () => {
      fireEvent(window, new Event('pagehide'))
    })
    expect(saves).toEqual([{ ...PLAN, notes: 'The bridge holds.' }])
  })

  test('a page hidden or left saves what is typed', async () => {
    await renderPrep()
    const notes = screen.getByLabelText('Notes')
    await act(async () => {
      fireEvent.change(notes, { target: { value: 'Locked the phone.' } })
      fireEvent(window, new Event('pagehide'))
    })
    await settle(() => saves.length > 0)
    expect(saves).toEqual([{ ...PLAN, notes: 'Locked the phone.' }])
  })

  test('leaving for another page of the app saves what is typed', async () => {
    await renderPrep()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'On my way.' } })
    })
    await act(async () => {
      cleanup()
    })
    expect(saves).toEqual([{ ...PLAN, notes: 'On my way.' }])
  })

  test('a save that fails says Not saved, and the next leave tries again', async () => {
    saveError = new Error('socket closed')
    const errors = spyOn(console, 'error').mockImplementation(() => {})
    await renderPrep()
    const notes = screen.getByLabelText('Notes')
    await act(async () => {
      fireEvent.change(notes, { target: { value: 'Kept?' } })
      fireEvent.blur(notes)
    })
    await settle(() => screen.queryByText('Not saved') !== null)
    expect(screen.getByText('Not saved')).toBeTruthy()
    saveError = null
    await act(async () => {
      fireEvent.blur(notes)
    })
    await settle(() => saves.length > 0)
    expect(saves).toEqual([{ ...PLAN, notes: 'Kept?' }])
    errors.mockRestore()
  })

  describe('changed on another screen', () => {
    const NEWER: GamePlan = { ...PLAN, notes: 'The bridge is mended.' }
    const notes = () => screen.getByLabelText('Notes') as HTMLTextAreaElement
    const press = (name: string) =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name }))
      })
    /** Typed here and left, after another screen saved `NEWER`. */
    async function refused() {
      keptFirst = NEWER
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'Toll at the ford.' } })
        fireEvent.blur(notes())
      })
      await settle(() => screen.queryByRole('alert') !== null)
    }

    test('a save names the plan it was typed over', async () => {
      await renderPrep()
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'One.' } })
        fireEvent.blur(notes())
      })
      expect(replaces).toEqual([[planVersion(PLAN)]])
    })

    test('once one is kept, a save no longer names what came before it', async () => {
      await renderPrep()
      for (const value of ['One.', 'Two.'])
        await act(async () => {
          fireEvent.change(notes(), { target: { value } })
          fireEvent.blur(notes())
        })
      expect(replaces).toEqual([[planVersion(PLAN)], [planVersion({ ...PLAN, notes: 'One.' })]])
    })

    test('the typed words stay, nothing more is saved, and keeping them saves over', async () => {
      await renderPrep()
      await refused()
      expect(notes().value).toBe('Toll at the ford.')
      expect(screen.getByText('Not saved')).toBeTruthy()
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'Toll at the ford, two guards.' } })
        fireEvent.blur(notes())
      })
      expect(replaces).toHaveLength(1)
      await press('Keep the plan here')
      expect(saves).toEqual([{ ...PLAN, notes: 'Toll at the ford, two guards.' }])
      expect(screen.queryByRole('alert')).toBeNull()
    })

    test('the newer plan is shown when chosen, and Undo brings the typed one back', async () => {
      await renderPrep()
      await refused()
      await press('Use the newer plan')
      expect(notes().value).toBe('The bridge is mended.')
      expect(saves).toEqual([])
      await settle(() => screen.queryByRole('button', { name: 'Undo' }) !== null)
      await press('Undo')
      expect(notes().value).toBe('Toll at the ford.')
      expect(saves).toEqual([{ ...PLAN, notes: 'Toll at the ford.' }])
    })

    test('leaving for another page and back, the typed words still wait', async () => {
      await renderPrep()
      await refused()
      await act(async () => {
        cleanup()
      })
      await renderPrep()
      expect(notes().value).toBe('Toll at the ford.')
      await press('Keep the plan here')
      expect(saves).toEqual([{ ...PLAN, notes: 'Toll at the ford.' }])
    })

    test('refused after the page was left and opened again, the typed words wait there', async () => {
      await renderPrep()
      let answer = () => {}
      answering = new Promise(resolve => {
        answer = resolve
      })
      keptFirst = NEWER
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'Toll at the ford.' } })
      })
      await act(async () => {
        cleanup()
      })
      await renderPrep()
      expect(notes().value).toBe('Toll at the ford.')
      await act(async () => {
        answer()
      })
      await settle(() => screen.queryByRole('alert') !== null)
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'Toll at the ford, two guards.' } })
      })
      await press('Keep the plan here')
      expect(saves).toEqual([{ ...PLAN, notes: 'Toll at the ford, two guards.' }])
    })

    test('Undo goes once the plan is changed here', async () => {
      await renderPrep()
      await refused()
      await press('Use the newer plan')
      await settle(() => screen.queryByRole('button', { name: 'Undo' }) !== null)
      const undo = screen.getByRole('button', { name: 'Undo' })
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'Mended, and guarded.' } })
        fireEvent.blur(notes())
        fireEvent.click(undo)
      })
      expect(notes().value).toBe('Mended, and guarded.')
      expect(saves).toEqual([{ ...PLAN, notes: 'Mended, and guarded.' }])
    })

    test('Undo goes once the plan is changed on another screen', async () => {
      const again = await renderPrep()
      await refused()
      await press('Keep the plan here')
      await settle(() => screen.queryByRole('button', { name: 'Undo' }) !== null)
      const undo = screen.getByRole('button', { name: 'Undo' })
      setQueryAnswers(
        { 'games.get': GAME, 'plan.get': { ...PLAN, notes: 'Later still.' } },
        { later: true }
      )
      await again()
      await act(async () => {
        fireEvent.click(undo)
      })
      expect(notes().value).toBe('Later still.')
      expect(saves).toHaveLength(1)
    })

    test('with nothing unsaved here, the screen follows the newer plan', async () => {
      const again = await renderPrep()
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'One.' } })
        fireEvent.blur(notes())
      })
      const mine = { ...PLAN, notes: 'One.' }
      setQueryAnswers({ 'games.get': GAME, 'plan.get': mine }, { later: true })
      await again()
      expect(notes().value).toBe('One.')
      setQueryAnswers({ 'games.get': GAME, 'plan.get': NEWER }, { later: true })
      await again()
      expect(notes().value).toBe('The bridge is mended.')
    })

    test('a read from before the save changes nothing; one after it that went back does', async () => {
      const again = await renderPrep()
      await act(async () => {
        fireEvent.change(notes(), { target: { value: 'One.' } })
        fireEvent.blur(notes())
      })
      setQueryAnswers({ 'games.get': GAME, 'plan.get': { ...PLAN } })
      await again()
      expect(notes().value).toBe('One.')
      setQueryAnswers({ 'games.get': GAME, 'plan.get': { ...PLAN } }, { later: true })
      await again()
      expect(notes().value).toBe('The bridge is out.')
    })

    test('a session removed goes from the plan as it is when the removal is confirmed', async () => {
      const again = await renderPrep()
      await click(screen.getByRole('button', { name: 'Remove The Crusher' }))
      setQueryAnswers({ 'games.get': GAME, 'plan.get': NEWER })
      await again()
      await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
      await settle(() => saves.length > 0)
      expect(saves).toEqual([{ ...NEWER, sessions: PLAN.sessions.slice(1) }])
    })
  })

  describe('a save that never landed', () => {
    beforeEach(() => {
      setQueryAnswers({ 'games.get': GAME, 'plan.get': PLAN, 'account.me': { _id: 'me' } })
    })
    const typeAndLoseIt = async () => {
      saveError = new Error('socket closed')
      const errors = spyOn(console, 'error').mockImplementation(() => {})
      await renderPrep()
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Last words.' } })
        fireEvent(window, new Event('pagehide'))
      })
      await settle(() => screen.queryByText('Not saved') !== null)
      errors.mockRestore()
      saveError = null
    }
    const copies = () => Object.keys(localStorage).filter(k => k.startsWith('su:plan-draft:'))

    test('leaves the words on the device, and the next page opened saves them', async () => {
      await typeAndLoseIt()
      const [name] = copies() as [string]
      const text = localStorage.getItem(name) as string
      // The tab is gone, and what it held with it.
      saveError = new Error('gone')
      const errors = spyOn(console, 'error').mockImplementation(() => {})
      await act(async () => {
        cleanup()
      })
      forgetPlans()
      errors.mockRestore()
      saveError = null
      localStorage.setItem(name, text)

      await renderPrep()
      expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Last words.')
      await act(async () => {
        fireEvent.blur(screen.getByLabelText('Notes'))
      })
      await settle(() => saves.length > 0)
      expect(saves).toEqual([{ ...PLAN, notes: 'Last words.' }])
      expect(replaces[0]).toContain(planVersion(PLAN))
      // Under the name it went by the first time, in case that landed.
      expect(saveIds).toEqual([JSON.parse(text).saveId])
      expect(copies()).toEqual([])
    })

    test('signed out in another tab, this one leaves no copy', async () => {
      localStorage.setItem('su:plans-forgotten', String(Date.now() + 60_000))
      await typeAndLoseIt()
      expect(copies()).toEqual([])
      // The same person signed in again there: the words are kept once more.
      localStorage.setItem(SESSION_KEY, 'me')
      saveError = new Error('socket closed')
      const errors = spyOn(console, 'error').mockImplementation(() => {})
      await act(async () => {
        fireEvent.blur(screen.getByLabelText('Notes'))
      })
      expect(copies()).toHaveLength(1)
      errors.mockRestore()
      localStorage.removeItem(SESSION_KEY)
    })

    const lost = (notes: string, sessions: unknown[] = []) =>
      JSON.stringify({ plan: { ...PLAN, notes, sessions }, was: [planVersion(PLAN)], saveId: 'x' })

    test('a day no save takes is left out, and the words beside it are here again', async () => {
      const bad = { id: 's-bad', date: '20260-12-01', note: 'A long note.' }
      localStorage.setItem('su:plan-draft:me:g1#a', lost('Typed.', [bad]))
      await renderPrep()
      expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Typed.')
      expect((screen.getByLabelText('Private note') as HTMLTextAreaElement).value).toBe(
        'A long note.'
      )
    })

    test('words typed over the copy this page was opened on take its place, the newest first', async () => {
      localStorage.setItem('su:plan-draft:me:g1#other', lost('From the other tab.'))
      const newest = JSON.stringify({ ...JSON.parse(lost('Newest.')), at: 5 })
      localStorage.setItem('su:plan-draft:me:g1#newest', newest)
      await typeAndLoseIt()
      expect(copies()).toHaveLength(2)
      expect(localStorage.getItem('su:plan-draft:me:g1#newest')).toBeNull()
      await act(async () => {
        fireEvent.blur(screen.getByLabelText('Notes'))
      })
      await settle(() => saves.length > 0)
      expect(copies()).toEqual(['su:plan-draft:me:g1#other'])
    })

    test('a save given up on after a later one set out lends its name to nothing', async () => {
      const errors = spyOn(console, 'error').mockImplementation(() => {})
      await renderPrep()
      const type = (value: string) =>
        act(async () => {
          fireEvent.change(screen.getByLabelText('Notes'), { target: { value } })
          fireEvent.blur(screen.getByLabelText('Notes'))
        })
      let giveUp = () => {}
      answering = new Promise((_, reject) => {
        giveUp = () => reject(new Error('timed out'))
      })
      await type('A')
      answering = null
      await type('AB')
      await act(async () => giveUp())
      await type('A')
      await settle(() => saves.length > 1)
      expect(saves.map(plan => plan.notes)).toEqual(['AB', 'A'])
      expect(new Set(asked).size).toBe(3)
      errors.mockRestore()
    })

    test('one tab’s save leaves another tab’s copy alone', async () => {
      await renderPrep()
      localStorage.setItem('su:plan-draft:me:g1#other', lost('From the other tab.'))
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Kept.' } })
        fireEvent.blur(screen.getByLabelText('Notes'))
      })
      await settle(() => saves.length > 0)
      expect(copies()).toEqual(['su:plan-draft:me:g1#other'])
    })

    test('a save that lands leaves no copy', async () => {
      await renderPrep()
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Kept.' } })
        fireEvent.blur(screen.getByLabelText('Notes'))
      })
      await settle(() => saves.length > 0)
      expect(copies()).toEqual([])
    })
  })

  test('another Campaign opened in its place gets none of the words typed for this one', async () => {
    const sent: string[] = []
    onSave = gameId => sent.push(gameId)
    const again = await renderPrep()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'For g1.' } })
    })
    await again('g2')
    await settle(() => saves.length > 0)
    expect(sent).toEqual(['g1'])
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('The bridge is out.')
  })

  test('leaving a field untouched saves nothing', async () => {
    await renderPrep()
    await act(async () => {
      fireEvent.blur(screen.getByLabelText('Notes'))
    })
    expect(saves).toEqual([])
  })

  test('a session’s day, title and note are each saved on leaving the field', async () => {
    await renderPrep()
    const early = within(
      within(screen.getByRole('list', { name: 'Session plans' })).getAllByRole(
        'listitem'
      )[0] as HTMLElement
    )
    const edit = async (label: string, value: string) => {
      const field = early.getByLabelText(label)
      await act(async () => {
        fireEvent.change(field, { target: { value } })
        fireEvent.blur(field)
      })
    }
    await edit('Title', 'Toll Gate')
    await edit('Private note', 'They pay or fight.')
    await edit('Day', '2026-12-12')
    await settle(() => saves.length === 3)
    expect(saves.at(-1)?.sessions.find(s => s.id === 's-early')).toEqual({
      id: 's-early',
      date: '2026-12-12',
      title: 'Toll Gate',
      note: 'They pay or fight.'
    })
    // Its new day puts it after the other session.
    expect(sessionDays()).toEqual(['2026-12-05', '2026-12-12'])
  })

  // MD2-06: the list re-sorted under the cursor, so the next field belonged to another session.
  test('a new day does not move a session until its form is left, and each form is numbered', async () => {
    await renderPrep()
    const items = () =>
      within(screen.getByRole('list', { name: 'Session plans' })).getAllByRole('listitem')
    expect(items().map(li => within(li).getByRole('heading').textContent)).toEqual([
      'Session 1',
      'Session 2'
    ])
    const early = within(items()[0] as HTMLElement)
    const day = early.getByLabelText('Day')
    // To the title beside it: the same form.
    await act(async () => {
      fireEvent.focus(day)
    })
    await act(async () => {
      fireEvent.change(day, { target: { value: '2026-12-12' } })
      fireEvent.blur(day, { relatedTarget: early.getByLabelText('Title') })
    })
    await settle(() => saves.length === 1)
    expect(sessionDays()).toEqual(['2026-12-12', '2026-12-05'])
    // Out of the form: now it takes its place.
    await act(async () => {
      fireEvent.blur(early.getByLabelText('Title'), { relatedTarget: document.body })
    })
    expect(sessionDays()).toEqual(['2026-12-05', '2026-12-12'])
  })

  // MD3-07: it took today's day, so it jumped above the planned ones as "Session 1".
  test('+ Add a session plan saves a new one after the last, numbered next and in view', async () => {
    const shown: Element[] = []
    const scroll = spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (
      this: Element
    ) {
      shown.push(this)
    })
    try {
      await renderPrep()
      await click(screen.getByRole('button', { name: '+ Add a session plan' }))
      await settle(() => saves.length > 0)
      const now = new Date()
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const day = today > '2026-12-06' ? today : '2026-12-06'
      expect(saves).toHaveLength(1)
      expect(saves[0]?.sessions).toHaveLength(3)
      expect(saves[0]?.sessions[2]).toMatchObject({ date: day, note: '' })
      expect(sessionDays()).toEqual(['2026-11-28', '2026-12-05', day])
      const rows = within(screen.getByRole('list', { name: 'Session plans' })).getAllByRole(
        'listitem'
      )
      expect(
        within(rows[2] as HTMLElement).getByRole('heading', { name: 'Session 3' })
      ).toBeTruthy()
      expect(shown).toEqual([rows[2] as Element])
    } finally {
      scroll.mockRestore()
    }
  })

  test('removing a session asks first, and Cancel keeps it', async () => {
    await renderPrep()
    await click(screen.getByRole('button', { name: 'Remove The Crusher' }))
    const dialog = within(screen.getByRole('alertdialog'))
    expect(dialog.getAllByText('Remove The Crusher?').length).toBeGreaterThan(0)
    expect(dialog.getByText(/removed for good/)).toBeTruthy()
    await click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(saves).toEqual([])
    expect(sessionDays()).toEqual(['2026-11-28', '2026-12-05'])
  })

  test('confirmed, the session is removed and the plan saved without it', async () => {
    await renderPrep()
    await click(screen.getByRole('button', { name: 'Remove The Crusher' }))
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await settle(() => saves.length > 0)
    expect(saves).toEqual([{ ...PLAN, sessions: PLAN.sessions.slice(1) }])
    expect(sessionDays()).toEqual(['2026-11-28'])
  })

  test('a remove that fails keeps the dialog open with a reason', async () => {
    saveError = new Error('socket closed')
    const errors = spyOn(console, 'error').mockImplementation(() => {})
    await renderPrep()
    await click(screen.getByRole('button', { name: 'Remove The Crusher' }))
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await settle(() => screen.queryByText('That did not work. Try again.') !== null)
    expect(
      within(screen.getByRole('alertdialog')).getByText('That did not work. Try again.')
    ).toBeTruthy()
    errors.mockRestore()
  })

  test('a remove that fails leaves a note still unsaved, and the plan as it was', async () => {
    const errors = spyOn(console, 'error').mockImplementation(() => {})
    const again = await renderPrep()
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Unsaved.' } })
    })
    saveError = new Error('socket closed')
    await click(screen.getByRole('button', { name: 'Remove The Crusher' }))
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    await settle(() => screen.queryByText('That did not work. Try again.') !== null)
    await click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))

    saveError = null
    setQueryAnswers({ 'games.get': GAME, 'plan.get': { ...PLAN } })
    await again()
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Unsaved.')
    expect(sessionDays()).toHaveLength(2)
    await act(async () => {
      cleanup()
    })
    expect(saves).toEqual([{ ...PLAN, notes: 'Unsaved.' }])
    errors.mockRestore()
  })
})
