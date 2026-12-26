/**
 * An encounter's page: the HP of each opponent, the Campaign it is prepared
 * for, and an opponent's copy.
 */

import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Encounter } from 'game-domain/schemas/encounter'
import { openMenu } from '../../../components/__tests__/openMenu'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import type { SyncState } from '../../../replica/syncContext'

// Module scope, before the imports below — see `serverMock.ts`.
const serverMocks = await installServerMocks()

afterAll(() => {
  serverMocks.restore()
})

const { ToasterMount, toast } = await import('../../../components/index')
const { SyncContext } = await import('../../../replica/syncContext')
const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { useEncounters, usePatterns } = await import('../../../replica/collections')
const { EncounterPage } = await import('../EncounterPage')
const { useSheetModeStore } = await import('../../sheet/sheetMode.model')

withSignedInBackend()

const NOW = '2026-10-24T00:00:00.000Z'

const raider = (id: string, name: string) => ({
  id,
  refSchema: 'npcs' as const,
  refSlug: 'raider',
  refName: 'Raider',
  name,
  maxHp: 3,
  statKind: 'hp' as const
})

const AMBUSH: Encounter = {
  id: 'enc-1',
  schemaVersion: 1,
  name: 'Ambush',
  opposition: [raider('o1', 'Raider'), raider('o2', 'Lookout'), raider('o3', 'Sniper')],
  tables: [],
  notes: '',
  createdAt: NOW,
  updatedAt: NOW
}

const connection: SyncState = { status: 'live', canWrite: true, outdated: false }

beforeEach(() => {
  // The sheet names the Games its reader runs (the For field).
  setQueryAnswers({ 'games.listMine': [] })
  useSheetModeStore.setState({ editing: true })
  toast.dismiss()
  resetStores()
  useEncounters.setState({ encounters: [AMBUSH], hydrated: true } as never)
  usePatterns.setState({ mechPatterns: [], hydrated: true })
})

async function settle(done: () => boolean = () => false): Promise<void> {
  for (let i = 0; i < 40 && !done(); i++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 5))
    })
  }
}

const current = () => useEncounters.getState().get('enc-1')

async function renderPage() {
  await act(async () => {
    render(
      <SyncContext.Provider value={connection}>
        <ToasterMount />
        <EncounterPage id="enc-1" />
      </SyncContext.Provider>
    )
  })
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el)
  })
}

async function choose(menuFor: string, item: string) {
  await click(screen.getByRole('button', { name: `More for ${menuFor}` }))
  await click(within(openMenu()).getByRole('menuitem', { name: item }))
}

describe('the HP of each opponent', () => {
  const counter = (name: string) => within(screen.getByRole('group', { name }))
  const step = (name: string, which: 'Decrease HP' | 'Increase HP') =>
    click(counter(name).getByRole('button', { name: which }))
  const sniperLeft = () => current()?.opposition.find(o => o.name === 'Sniper')?.currentHp

  test('counts down on its own row while reading, says Down at 0, and All to full undoes it', async () => {
    useSheetModeStore.setState({ editing: false })
    await renderPage()
    expect(screen.queryByRole('button', { name: 'All to full' })).toBeNull()
    const max = current()?.opposition.find(o => o.name === 'Sniper')?.maxHp ?? 0
    // Each tap counts, however quick: none waits for the one before to save.
    for (let tap = 0; tap < max; tap++) await step('Sniper', 'Decrease HP')
    await settle(() => sniperLeft() === 0)
    expect(sniperLeft()).toBe(0)
    expect(screen.getAllByText('Down')).toHaveLength(1)
    // The others keep theirs.
    expect(current()?.opposition.filter(o => o.currentHp !== undefined)).toHaveLength(1)

    await click(screen.getByRole('button', { name: 'All to full' }))
    await settle(() => sniperLeft() === undefined)
    expect(screen.queryByText('Down')).toBeNull()
    await click(await screen.findByRole('button', { name: 'Undo' }))
    await settle(() => sniperLeft() === 0)
    expect(sniperLeft()).toBe(0)
  })

  test('a tap right after Undo goes on from what Undo put back', async () => {
    await renderPage()
    await step('Sniper', 'Decrease HP')
    await step('Sniper', 'Decrease HP')
    await click(screen.getByRole('button', { name: 'All to full' }))
    const max = current()?.opposition.find(o => o.name === 'Sniper')?.maxHp ?? 0
    await click(await screen.findByRole('button', { name: 'Undo' }))
    await step('Sniper', 'Increase HP')
    await settle(() => sniperLeft() === max - 1)
    expect(sniperLeft()).toBe(max - 1)
  })

  test('comes back with a removed opponent, also when its count was still saving', async () => {
    await renderPage()
    await step('Sniper', 'Decrease HP')
    await choose('Sniper', 'Remove')
    await settle(() => current()?.opposition.length === 2)
    await click(await screen.findByRole('button', { name: 'Undo' }))
    await settle(() => current()?.opposition.length === 3)
    const back = current()?.opposition.find(o => o.name === 'Sniper')
    expect(back?.currentHp).toBe((back?.maxHp ?? 0) - 1)
  })
})

describe('the Campaign an encounter is prepared for', () => {
  const GAMES = [
    { _id: 'g1', name: 'Rust Road', tableRunner: true },
    { _id: 'g2', name: 'Dust Bowl', tableRunner: true },
    { _id: 'g3', name: 'I only play here', tableRunner: false }
  ]

  test('For offers only the Campaigns its reader runs, and Any Campaign', async () => {
    setQueryAnswers({ 'games.listMine': GAMES })
    await renderPage()
    const select = screen.getByLabelText('Campaign') as HTMLSelectElement
    expect([...select.options].map(o => o.textContent)).toEqual([
      'Any Campaign',
      'Rust Road',
      'Dust Bowl'
    ])
    expect(select.value).toBe('')
    await act(async () => {
      fireEvent.change(select, { target: { value: 'g2' } })
    })
    await settle(() => current()?.gameId === 'g2')
    expect(current()?.gameId).toBe('g2')
    // Its way back is now that Game's Prep.
    expect(screen.getByRole('link', { name: /Campaign Prep/ }).getAttribute('href')).toBe(
      '/campaigns/g2?tab=prep'
    )
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Campaign'), { target: { value: '' } })
    })
    await settle(() => current()?.gameId === undefined)
    expect(current()?.gameId).toBeUndefined()
    expect(screen.getByRole('link', { name: /NPCs & Encounters/ }).getAttribute('href')).toBe(
      '/campaigns/#mediators-kit'
    )
  })

  test('a reader who runs no Campaign is not asked', async () => {
    setQueryAnswers({ 'games.listMine': [GAMES[2]] })
    await renderPage()
    expect(screen.queryByLabelText('For')).toBeNull()
  })
})

describe("an opponent's copy", () => {
  test('Make a copy fields another of it, numbered', async () => {
    await renderPage()
    await choose('Raider', 'Make a copy')
    await settle(() => current()?.opposition.length === 4)
    const copy = current()?.opposition.find(o => !['o1', 'o2', 'o3'].includes(o.id))
    expect(copy).toMatchObject({ refSlug: 'raider' })
    expect(copy?.name).not.toBe('Raider')
  })
})
