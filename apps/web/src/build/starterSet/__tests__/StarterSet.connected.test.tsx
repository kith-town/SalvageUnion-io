import { afterAll, beforeEach, describe, expect, test } from 'bun:test'

/**
 * Copying a book's build, signed in: "Make a copy" on its sheet, and the
 * Starter Kit, the builder that starts from a premade crew. It copies at once
 * with Undo in its notice (a menu of where first, for a player in a Game), a
 * pilot with their mech already assigned, and the player lands on the copy in
 * Sheet mode. The template is left as it was.
 *
 * Queries are answered **by name** — see `serverMock.ts`.
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'
import type { SyncState } from '../../../replica/syncContext'
import type { StarterKitSearch } from '../starterKitSearch.model'
import { WHOLE_CREW } from '../starterKitSearch.model'

// Module scope, before the imports below: `mock.module` only affects imports
// that resolve after it runs.
const serverMocks = await installServerMocks({
  // The store commits the copy to the server first; the router records where
  // the copy lands.
  router: 'probed'
})

const { SyncContext } = await import('../../../replica/syncContext')
const { hydrateStores } = await import('../../../components/__tests__/hydrateStores')
const { resetStores } = await import('../../../replica/__tests__/resetStores')
const { withSignedInBackend } = await import('../../../replica/__tests__/signedInBackend')
const { useUnits } = await import('../../../replica/units')
const { useSheetModeStore } = await import('../../sheet/sheetMode.model')
const { toast } = await import('../../../components/index')
const { STARTER_PILOTS } = await import('game-domain/starterSet/starterSet')
const { StarterSheetView } = await import('../StarterSheetView')
const { StarterKit } = await import('../StarterKit')

withSignedInBackend()

afterAll(() => serverMocks.restore())

const CONNECTED = {
  status: 'live' as const,
  canWrite: true,
  outdated: false
}

const IN_A_GAME = {
  'games.listMine': [{ _id: 'g1', name: 'The Long Haul', mediator: false, tableRunner: false }]
}

beforeEach(async () => {
  setQueryAnswers(IN_A_GAME)
  serverMocks.navigations.length = 0
  resetStores()
  await hydrateStores()
})

function renderBonesaw() {
  render(
    <SyncContext.Provider value={CONNECTED}>
      <StarterSheetView kind="pilot" id="starter-pilot-bonesaw" />
    </SyncContext.Provider>
  )
}

describe('Make a copy', () => {
  test('one press copies to the Training Bay with Undo; the pilot arrives with their mech assigned, and you land on the copy in Sheet mode (r5 B18, C13)', async () => {
    // In no Game there is one place to copy to, so the button copies at once.
    setQueryAnswers({ 'games.listMine': [] })
    useSheetModeStore.getState().setEditing(true)
    const said: { text: unknown; options: unknown }[] = []
    const success = toast.success
    toast.success = ((text: unknown, options: unknown) => {
      said.push({ text, options })
      return 0
    }) as typeof toast.success
    const template = structuredClone(STARTER_PILOTS[0])
    renderBonesaw()

    try {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }))
      })
      await waitFor(() => expect(serverMocks.navigations).toHaveLength(1))
    } finally {
      toast.success = success
    }
    // No confirm: nothing is lost by copying, and the notice takes it back.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const [notice] = said
    expect(notice?.text).toBe('Copied Bonesaw and Scrapper to your Training Bay.')
    const options = notice?.options as {
      description: string
      action: { label: string; onClick: () => void }
    }
    expect(options.description).toContain('stays as Leyline Press published it')
    expect(options.action.label).toBe('Undo')
    // A fresh copy opens in Sheet mode, whichever tab the player last used.
    expect(useSheetModeStore.getState().editing).toBe(false)

    const [copy] = useUnits.getState().list('pilot')
    expect(copy?.name).toBe('Bonesaw')
    expect(copy?.gameId).toBeNull()
    expect(copy?.seedRef).toBe('starter-pilot-bonesaw')
    expect(copy?.id).not.toBe('starter-pilot-bonesaw')
    // Their mech came too, a build of the player's own, assigned to the copy.
    const [mech] = useUnits.getState().list('mech')
    expect(mech?.name).toBe('Scrapper')
    expect(mech?.gameId).toBeNull()
    expect(useUnits.getState().softLinks.map(l => [l.type, l.from.id, l.to.id])).toEqual([
      ['mech-to-pilot', mech?.id as string, copy?.id as string]
    ])
    // The player lands on the copy.
    expect(serverMocks.navigations).toEqual([{ to: `/pilots/${copy?.id}` }])
    // The template is untouched.
    expect(STARTER_PILOTS[0]).toEqual(template)
    // Undo deletes the copy and its mech again.
    await act(async () => {
      options.action.onClick()
    })
    await waitFor(() => expect(useUnits.getState().list('pilot')).toHaveLength(0))
    expect(useUnits.getState().list('mech')).toHaveLength(0)
  })

  test('a player in a Campaign picks where on the sheet too, under the same name', async () => {
    renderBonesaw()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Make a copy' }))
    })
    const options = within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map(o => o.textContent)
    expect(options).toEqual(['Training Bay', 'The Long Haul'])
  })
})

describe('the Starter Kit', () => {
  /** The builder with its address held here, as the route holds it. */
  function Kit({ from }: { from: StarterKitSearch }) {
    const [search, setSearch] = useState(from)
    return <StarterKit search={search} onSearch={setSearch} />
  }

  const renderKit = (from: StarterKitSearch = {}, connection: SyncState = CONNECTED) =>
    render(
      <SyncContext.Provider value={connection}>
        <Kit from={from} />
      </SyncContext.Provider>
    )

  const press = (name: string | RegExp, role = 'button') =>
    act(async () => {
      fireEvent.click(screen.getByRole(role, { name }))
    })
  const next = () => screen.getByRole('button', { name: /^Next/ })

  test('a crew, one Pilot of it, and a Campaign: the pilot and their mech arrive there', async () => {
    renderKit()
    // Nothing is picked for the player, and no step is passed without a pick.
    expect(next().hasAttribute('disabled')).toBe(true)
    await press('Starter Set', 'radio')
    await press(/^Next/)
    expect(next().hasAttribute('disabled')).toBe(true)
    await press('Bonesaw', 'radio')
    // Their sheets are there to read before taking them.
    expect(screen.getByRole('link', { name: 'Scrapper' }).getAttribute('href')).toMatch(
      /^\/starter\/mech\//
    )
    await press(/^Next/)
    await press('The Long Haul', 'radio')
    await press('Add this Pilot')
    await waitFor(() => expect(serverMocks.navigations).toHaveLength(1))
    const [copy] = useUnits.getState().list('pilot')
    expect(copy?.gameId).toBe('g1')
    expect(useUnits.getState().list('mech')[0]?.gameId).toBe('g1')
    expect(useUnits.getState().softLinks).toHaveLength(1)
    expect(serverMocks.navigations).toEqual([{ to: `/pilots/${copy?.id}` }])
  })

  test('the whole crew lands in the Training Bay, linked as the book has them', async () => {
    renderKit({ crew: 'starter-set', who: WHOLE_CREW, step: 3 })
    // A Crawler goes only to a table its owner runs (ADR-037), and this one is not theirs.
    expect(screen.queryByRole('radio', { name: 'The Long Haul' })).toBeNull()
    await press('Add the crew')
    await waitFor(() => expect(serverMocks.navigations).toEqual([{ to: '/' }]))
    expect(useUnits.getState().list('pilot')).toHaveLength(6)
    expect(useUnits.getState().list('mech')).toHaveLength(6)
    expect(useUnits.getState().list('crawler')).toHaveLength(1)
  })

  test('only the Starter Set’s whole crew can start a Campaign', () => {
    const offer = () => screen.queryByRole('button', { name: '+ New Campaign' })
    const { unmount } = renderKit({ crew: 'starter-set', who: WHOLE_CREW, step: 3 })
    expect(offer()).toBeTruthy()
    unmount()
    renderKit({ crew: 'quickstart', who: WHOLE_CREW, step: 3 })
    expect(offer()).toBeNull()
  })

  test('another crew drops the pick made in the first', async () => {
    renderKit({ crew: 'starter-set', who: 'starter-pilot-bonesaw' })
    await press('Quickstart', 'radio')
    await press(/^Next/)
    expect(next().hasAttribute('disabled')).toBe(true)
  })

  test('signed out, finishing asks for the sign-in and copies nothing', async () => {
    renderKit(
      { crew: 'starter-set', who: 'starter-pilot-bonesaw', step: 3 },
      { status: 'signedOut', canWrite: false, outdated: false }
    )
    await press('Add this Pilot')
    expect(screen.getByRole('dialog').textContent).toContain('Your picks are waiting')
    expect(useUnits.getState().list('pilot')).toHaveLength(0)
  })

  test('offline it says why it cannot finish', () => {
    renderKit(
      { crew: 'starter-set', who: WHOLE_CREW, step: 3 },
      { status: 'offline', canWrite: false, outdated: false }
    )
    expect(screen.getByRole('button', { name: 'Add the crew' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Reconnect to the internet to continue')).toBeTruthy()
  })
})
