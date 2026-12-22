import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'

/**
 * The Game / shelf controls (ADR-030 §2): the
 * live-sheet move, and a shelf item's "Move to a Game…" (Shelves).
 *
 * What these pin: both render nothing for somebody who is not signed in
 * (there is no second container to offer), all list the account's Games once
 * loaded, a move re-stamps `gameId` on the SAME entity rather than copying it,
 * a move OUT of a Game asks first (and does nothing until confirmed), a move
 * INTO one asks only when it clears an assignment (ADR-037) and otherwise runs
 * at once, a row offers only the Games the server would accept for its kind,
 * and a record in a container the account cannot reach says so instead of
 * reading as "in your shelves".
 *
 * Signed in here means a real `SyncProvider` over a stubbed session, with the
 * Worker's calls recorded: a move is `entities.move`.
 */

import {
  crawlerFixture,
  FIXTURE_NOW,
  mechFixture,
  pilotFixture
} from '../../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../../components/__tests__/serverMock'

let authed = true
const serverWrites: { name: string; args: Record<string, unknown> }[] = []
/** Set to make the next server commit fail, as an offline or refused write would. */
let failWrites = false

const serverMocks = await installServerMocks({
  authReact: { useSession: () => ({ isAuthenticated: authed, isLoading: false }) },
  call: (name, args) => {
    if (failWrites) throw new Error('entities.move answered 500')
    serverWrites.push({ name, args: args as Record<string, unknown> })
  }
})

const { MoveToContainerControl } = await import('../MoveToContainerControl')
const { ToasterMount } = await import('../../../components/index')
const { MoveToGameDialog } = await import('../../shelves/MoveToGameDialog')
const { useConfirm } = await import('../../../components/shared/useConfirm')
const { SyncProvider } = await import('../../../replica/SyncProvider')
const { useUnits } = await import('../../../replica/units')
const { resetSync, setSyncStatus } = await import('../../../replica/sync')
const { resetStores } = await import('../../../replica/__tests__/resetStores')

afterAll(() => {
  serverMocks.restore()
})

const GAMES = [
  { _id: 'g1', name: 'Union Crawler #430' },
  { _id: 'g2', name: 'The Long Haul' }
]

const wrap = (ui: ReactNode) => render(<SyncProvider>{ui}</SyncProvider>)

beforeEach(() => {
  authed = true
  failWrites = false
  serverWrites.length = 0
  resetStores()
  // The server's first answer is in.
  useUnits.getState().markArrived(['pilot', 'mech', 'crawler', 'npc', 'softLink'])
  setQueryAnswers({ 'games.listMine': GAMES })
})

afterEach(() => {
  // Process-global: a leaked signed-in state changes what later files exercise.
  resetSync()
})

type MoveProps = Omit<ComponentProps<typeof MoveToContainerControl>, 'confirm'>

/** The control as the sheet mounts it: the confirm owned by an ancestor. */
function MoveHarness(props: MoveProps) {
  const { confirm, dialog } = useConfirm()
  return (
    <>
      <MoveToContainerControl {...props} confirm={confirm} />
      {dialog}
    </>
  )
}

/** A signed-in player's pilot, held in the store where a move will look for it. */
async function heldPilot(gameId: string | null) {
  const pilot = pilotFixture({ id: 'p1', name: 'Mira Cole', gameId })
  // Held the way a signed-in player's roster is: adopted as the server sent it.
  // `SyncProvider` pushes this same signed-in state on mount; pushing it
  // first lets the move commit.
  setSyncStatus('live')
  await useUnits.getState().adopt('pilot', pilot)
  return pilot
}

const gameIdOf = () => useUnits.getState().list('pilot')[0]?.gameId

/** Thresher, a mech on the shelf, flying Mira Cole (who must be held first). */
async function pairedWithShelfMech() {
  await useUnits.getState().adopt('mech', mechFixture({ id: 'm1', name: 'Thresher', gameId: null }))
  await useUnits.getState().adopt('softLink', {
    id: 'link-pairing',
    type: 'mech-to-pilot',
    from: { type: 'mech', id: 'm1' },
    to: { type: 'pilot', id: 'p1' },
    createdAt: FIXTURE_NOW
  })
}

/** Big Sal, a crawler on the shelf, crewed by Mira Cole (who must be held first). */
async function crewingShelfCrawler() {
  await useUnits
    .getState()
    .adopt('crawler', crawlerFixture({ id: 'c1', name: 'Big Sal', gameId: null }))
  await useUnits.getState().adopt('softLink', {
    id: 'link-crew',
    type: 'pilot-to-crawler',
    from: { type: 'pilot', id: 'p1' },
    to: { type: 'crawler', id: 'c1' },
    createdAt: FIXTURE_NOW
  })
}

const linkIds = () => useUnits.getState().softLinks.map(l => l.id)

describe('MoveToContainerControl', () => {
  test('renders nothing for somebody who is not signed in', () => {
    authed = false
    const { container } = wrap(
      <MoveHarness entityType="pilot" entityId="p1" entity={{ name: 'Mira Cole', gameId: null }} />
    )
    expect(container.textContent).toBe('')
  })

  test('a move re-homes the same entity — same id, new gameId, sent to the server', async () => {
    const pilot = await heldPilot(null)
    let changed = 0
    wrap(
      <>
        <MoveHarness entityType="pilot" entityId="p1" entity={pilot} onChanged={() => changed++} />
        <ToasterMount />
      </>
    )

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'game:g1' }
    })

    await waitFor(() => expect(changed).toBe(1))
    // The move says where it went, as a shelf row's does (MD2-14).
    expect(await screen.findByText('Moved Mira Cole to Union Crawler #430.')).toBeTruthy()
    // Into a Game from the Shelf, with nothing to clear: no confirm.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const pilots = useUnits.getState().list('pilot')
    // One entity, moved — never a copy. A copy would leave two of the same
    // character with no way to tell which one the table can see.
    expect(pilots.map(p => [p.id, p.gameId])).toEqual([['p1', 'g1']])
    // A move is a handoff between rooms (`entities.move`).
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p1',
      gameId: 'g1'
    })
  })

  test('a crawler moves as any unit does, by a handoff between rooms', async () => {
    setQueryAnswers({
      'games.listMine': [
        { _id: 'g1', name: 'Run by me', tableRunner: true },
        { _id: 'g2', name: 'Not mine to run', tableRunner: false }
      ]
    })
    const crawler = crawlerFixture({ id: 'c1', gameId: null })
    setSyncStatus('live')
    await useUnits.getState().adopt('crawler', crawler)
    let changed = 0
    wrap(
      <MoveHarness
        entityType="crawler"
        entityId="c1"
        entity={crawler}
        onChanged={() => changed++}
      />
    )

    const select = screen.getByLabelText(
      'Move to a Campaign or your Training Bay'
    ) as HTMLSelectElement
    // Only a Game this user runs is on offer for a crawler (ADR-037).
    expect([...select.options].map(o => o.textContent)).toEqual(['Training Bay', 'Run by me'])

    fireEvent.change(select, { target: { value: 'game:g1' } })

    await waitFor(() => expect(changed).toBe(1))
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'crawler',
      appId: 'c1',
      gameId: 'g1'
    })
  })

  test('a crawler in a Campaign somebody else runs offers nowhere to go', () => {
    setQueryAnswers({ 'games.listMine': [{ _id: 'g2', name: 'Not mine', tableRunner: false }] })
    wrap(
      <MoveHarness
        entityType="crawler"
        entityId="c1"
        entity={crawlerFixture({ id: 'c1', gameId: 'g2' })}
      />
    )
    const select = screen.getByLabelText(
      'Move to a Campaign or your Training Bay'
    ) as HTMLSelectElement
    expect([...select.options].map(o => o.textContent)).toEqual(['Not mine'])
    expect(select.disabled).toBe(true)
  })

  test('a container the account cannot reach is named, not passed off as Training Bay', () => {
    wrap(
      <MoveHarness
        entityType="pilot"
        entityId="p1"
        entity={{ name: 'Mira Cole', gameId: 'phantom' }}
      />
    )
    const select = screen.getByLabelText(
      'Move to a Campaign or your Training Bay'
    ) as HTMLSelectElement
    expect(select.value).toBe('game:phantom')
    expect(select.selectedOptions[0]?.textContent).toBe('Unknown Campaign')
  })
})

describe('MoveToContainerControl — moving into a Campaign clears an assignment', () => {
  const select = () =>
    screen.getByLabelText('Move to a Campaign or your Training Bay') as HTMLSelectElement

  test('asks first, naming what is cleared, and writes nothing until confirmed', async () => {
    const pilot = await heldPilot(null)
    await pairedWithShelfMech()
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(select(), { target: { value: 'game:g1' } })

    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Move Mira Cole into Union Crawler #430?')
    expect(dialog.textContent).toContain(
      'Their pairing with Thresher (still in your Training Bay) is cleared.'
    )
    expect(gameIdOf()).toBeNull()
    expect(linkIds()).toEqual(['link-pairing'])
    expect(serverWrites).toHaveLength(0)
  })

  test('Cancel leaves the build, its pairing and the select where they were', async () => {
    const pilot = await heldPilot(null)
    await pairedWithShelfMech()
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(select(), { target: { value: 'game:g1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(gameIdOf()).toBeNull()
    expect(linkIds()).toEqual(['link-pairing'])
    expect(serverWrites).toHaveLength(0)
    expect(select().value).toBe('shelf')
  })

  test('confirming moves it, and clears exactly what the dialog named', async () => {
    const pilot = await heldPilot(null)
    await pairedWithShelfMech()
    let changed = 0
    wrap(
      <MoveHarness entityType="pilot" entityId="p1" entity={pilot} onChanged={() => changed++} />
    )

    fireEvent.change(select(), { target: { value: 'game:g1' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    })

    await waitFor(() => expect(changed).toBe(1))
    expect(gameIdOf()).toBe('g1')
    expect(linkIds()).toEqual([])
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p1',
      gameId: 'g1'
    })
  })
})

describe('MoveToContainerControl — taking a build out of a Campaign', () => {
  test('asks first, naming the game, and moves nothing until confirmed', async () => {
    const pilot = await heldPilot('g1')
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'shelf' }
    })

    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Move Mira Cole out of Union Crawler #430?')
    expect(dialog.textContent).toContain('goes back to your Training Bay')
    // A move prunes what it would leave straddling two containers (ADR-037).
    expect(dialog.textContent).toContain(
      'Their crawler assignment in Union Crawler #430 is cleared'
    )
    expect(gameIdOf()).toBe('g1')
    expect(serverWrites).toHaveLength(0)
  })

  test('Cancel leaves it in the game', async () => {
    const pilot = await heldPilot('g1')
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'shelf' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(gameIdOf()).toBe('g1')
    expect(serverWrites).toHaveLength(0)
    // The select still says where the build actually is.
    expect(
      (screen.getByLabelText('Move to a Campaign or your Training Bay') as HTMLSelectElement).value
    ).toBe('game:g1')
  })

  test('confirming moves it to your shelves', async () => {
    const pilot = await heldPilot('g1')
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'shelf' }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move to your Training Bay' }))
    })

    await waitFor(() => expect(gameIdOf()).toBeNull())
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p1',
      gameId: null
    })
  })

  test('a move to another game is asked about too, naming both', async () => {
    const pilot = await heldPilot('g1')
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'game:g2' }
    })

    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Move Mira Cole to The Long Haul?')
    expect(dialog.textContent).toContain('leaves Union Crawler #430’s roster')
    expect(gameIdOf()).toBe('g1')
  })

  test('a failed move keeps the dialog open with a reason, and the build where it was', async () => {
    const pilot = await heldPilot('g1')
    wrap(<MoveHarness entityType="pilot" entityId="p1" entity={pilot} />)

    fireEvent.change(screen.getByLabelText('Move to a Campaign or your Training Bay'), {
      target: { value: 'shelf' }
    })
    failWrites = true
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move to your Training Bay' }))
    })

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    // The redacted server string is never what the player reads.
    expect(screen.getByRole('alert').textContent).toBe('Mira Cole could not be moved. Try again.')
    expect(gameIdOf()).toBe('g1')
  })
})

type DialogProps = Omit<ComponentProps<typeof MoveToGameDialog>, 'confirm' | 'onClose'>

/** The dialog as Shelves mounts it: the confirm owned by the page. */
function DialogHarness(props: DialogProps) {
  const { confirm, dialog } = useConfirm()
  return (
    <>
      <MoveToGameDialog {...props} onClose={() => {}} confirm={confirm} />
      {dialog}
    </>
  )
}

/** `GAMES`, with who runs each — the shape the move rules read. */
const GAMES_RUN = GAMES.map(g => ({ ...g, tableRunner: false }))

describe('MoveToGameDialog — "Move to a Campaign…" in a Training Bay item', () => {
  const RUN_AND_NOT = [
    { _id: 'g1', name: 'Run by me', tableRunner: true },
    { _id: 'g2', name: 'Not mine to run', tableRunner: false }
  ]
  // Each destination is a Compact (ruleset §1.9), the whole Compact the pick.
  const choices = () =>
    within(screen.getByRole('list', { name: 'Where to' }))
      .getAllByRole('button')
      .map(row => row.getAttribute('aria-label'))
  const pilotIn = (gameId: string | null) => ({
    type: 'pilot' as const,
    id: 'p1',
    entity: { name: 'Mira Cole', gameId }
  })

  test('a pilot or mech may go into any of my Campaigns', () => {
    wrap(<DialogHarness subject={pilotIn(null)} games={RUN_AND_NOT} />)
    expect(choices()).toEqual(['Run by me', 'Not mine to run'])
  })

  test('out of a Campaign, the shelf reads "Not in a Campaign"', () => {
    wrap(<DialogHarness subject={pilotIn('g1')} games={RUN_AND_NOT} />)
    expect(choices()).toEqual(['Not in a Campaign', 'Not mine to run'])
  })

  test('a crawler only into a Campaign I run — and with none, it says so', () => {
    const hulk = { type: 'crawler' as const, id: 'c1', entity: { name: 'Hulk', gameId: null } }
    wrap(<DialogHarness subject={hulk} games={RUN_AND_NOT} />)
    expect(choices()).toEqual(['Run by me'])

    cleanup()
    wrap(<DialogHarness subject={hulk} games={RUN_AND_NOT.slice(1)} />)
    expect(screen.queryByRole('list', { name: 'Where to' })).toBeNull()
    expect(screen.getByText(/Only a Campaign’s Mediator can bring its crawler/)).toBeTruthy()
  })

  test('moving in asks nothing and re-homes the same entity on the server', async () => {
    const pilot = await heldPilot(null)
    wrap(<DialogHarness subject={{ type: 'pilot', id: 'p1', entity: pilot }} games={GAMES_RUN} />)

    fireEvent.click(screen.getByRole('button', { name: 'The Long Haul' }))

    await waitFor(() => expect(gameIdOf()).toBe('g2'))
    // Into a Game with nothing to clear: no confirm.
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(
      useUnits
        .getState()
        .list('pilot')
        .map(p => p.id)
    ).toEqual(['p1'])
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p1',
      gameId: 'g2'
    })
  })

  test('a pilot’s mech moves in with them and stays assigned, with nothing to ask (LG-08)', async () => {
    const pilot = await heldPilot(null)
    await pairedWithShelfMech()
    wrap(<DialogHarness subject={{ type: 'pilot', id: 'p1', entity: pilot }} games={GAMES_RUN} />)

    fireEvent.click(screen.getByRole('button', { name: 'The Long Haul' }))

    await waitFor(() => expect(useUnits.getState().list('mech')[0]?.gameId).toBe('g2'))
    expect(gameIdOf()).toBe('g2')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    // The pairing came through the move: redrawn once both ends are in the Game.
    await waitFor(() =>
      expect(useUnits.getState().softLinks.map(l => [l.type, l.from.id, l.to.id])).toEqual([
        ['mech-to-pilot', 'm1', 'p1']
      ])
    )
    expect(serverWrites.filter(w => w.name === 'entities.move').map(w => w.args.appId)).toEqual([
      'p1',
      'm1'
    ])
  })

  test('a move that clears an assignment asks first and writes nothing until confirmed', async () => {
    const pilot = await heldPilot(null)
    await crewingShelfCrawler()
    wrap(<DialogHarness subject={{ type: 'pilot', id: 'p1', entity: pilot }} games={GAMES_RUN} />)

    fireEvent.click(screen.getByRole('button', { name: 'The Long Haul' }))

    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Move Mira Cole into The Long Haul?')
    expect(dialog.textContent).toContain('They leave Big Sal’s crew.')
    expect(gameIdOf()).toBeNull()
    expect(linkIds()).toEqual(['link-crew'])
    expect(serverWrites).toHaveLength(0)
  })

  test('confirming moves it and clears the crew link', async () => {
    const pilot = await heldPilot(null)
    await crewingShelfCrawler()
    wrap(<DialogHarness subject={{ type: 'pilot', id: 'p1', entity: pilot }} games={GAMES_RUN} />)

    fireEvent.click(screen.getByRole('button', { name: 'The Long Haul' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    })

    await waitFor(() => expect(gameIdOf()).toBe('g2'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(linkIds()).toEqual([])
    expect(serverWrites.find(w => w.name === 'entities.move')?.args).toEqual({
      kind: 'pilot',
      appId: 'p1',
      gameId: 'g2'
    })
  })

  test('back out of a Campaign always asks first', async () => {
    const pilot = await heldPilot('g1')
    wrap(<DialogHarness subject={{ type: 'pilot', id: 'p1', entity: pilot }} games={GAMES_RUN} />)

    fireEvent.click(screen.getByRole('button', { name: 'Not in a Campaign' }))

    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(gameIdOf()).toBe('g1')
    expect(serverWrites).toHaveLength(0)
  })
})
