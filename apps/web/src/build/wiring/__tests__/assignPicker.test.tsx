/**
 * AssignPicker — the one rail picker, with an injected store.
 *
 * What it must get right, and what each block below pins:
 *
 *  - **Where candidates come from.** Only the subject's container — the same
 *    Game, or your shelves — and only when signed in; signed out there is one pile
 *    and nothing is filtered. A pilot in one Game is never offered a crawler
 *    in another, which the server would refuse.
 *  - **Which way the link points.** The schema decides, not the sheet: the
 *    picked mech is `from` on a pilot sheet, the mech itself is on its own.
 *  - **Refusals land in the dialog,** in player copy — never a raw defect.
 *
 * Replacement and independence run against the real store in
 * `assignPicker-store.test.tsx`; here `create` is a mock, so they would only
 * test the mock.
 */

import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Container } from 'game-domain/container'
import { SHELF } from 'game-domain/container'
import { CROSS_CONTAINER_REFUSAL } from 'game-domain/links/linkRules'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { SoftLink } from 'game-domain/schemas/softLink'
import type { ReactElement } from 'react'
import { FIXTURE_NOW } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import { LinkRefused } from '../../../lib/links/linkRefused'
import { RoomDeclined } from '../../../replica/roomSocket'
import type { SyncState } from '../../../replica/syncContext'
import { SIGNED_OUT, SyncContext } from '../../../replica/syncContext'
import type { AssignPickerStore } from '../AssignPicker'
import { AssignPicker } from '../AssignPicker'

beforeAll(hydrateStores)

const CONNECTED: SyncState = { ...SIGNED_OUT, status: 'live' }
const GAME: Container = { kind: 'game', gameId: 'g1' }

function pilot(id: string, name: string, gameId: string | null = null): Pilot {
  return {
    id,
    schemaVersion: 1,
    name,
    callsign: `${id}-callsign`,
    classRef: 'scavenger',
    abilities: [],
    equipment: [],
    motto: '',
    keepsake: '',
    appearance: '',
    background: '',
    conditions: [],
    gameId,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW
  }
}

function mech(id: string, name: string, gameId: string | null = null): Mech {
  return {
    id,
    schemaVersion: 1,
    name,
    chassisRef: 'iron-mongrel',
    systems: [],
    modules: [],
    cargoLots: [],
    conditions: [],
    gameId,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW
  }
}

function crawler(id: string, name: string, gameId: string | null = null): Crawler {
  return {
    id,
    schemaVersion: 1,
    name,
    techLevel: 2,
    systems: [],
    gameId,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW
  }
}

type CreateFn = (type: 'softLink', input: Omit<SoftLink, 'id' | 'createdAt'>) => Promise<SoftLink>

function makeStore(
  over: Partial<AssignPickerStore> & { create?: CreateFn } = {}
): AssignPickerStore & { create: ReturnType<typeof mock<CreateFn>> } {
  const create = mock<CreateFn>(
    over.create ?? (async (_type, input) => ({ ...input, id: 'link-new', createdAt: FIXTURE_NOW }))
  )
  return {
    softLinks: [],
    pilots: [],
    mechs: [],
    crawlers: [],
    delete: mock(async () => {}),
    ...over,
    create
  }
}

/** The three crawlers every scoping test reads: one per container. */
const crawlers = [
  crawler('c-game', 'Campaign Crawler', 'g1'),
  crawler('c-other', 'Other Campaign Crawler', 'g2'),
  crawler('c-shelf', 'Shelf Crawler', null)
]

function inMode(state: SyncState, ui: ReactElement) {
  return render(<SyncContext.Provider value={state}>{ui}</SyncContext.Provider>)
}

/** Open the picker: its dialog is a lazy chunk, so wait for it to draw. */
async function open(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
  await screen.findByRole('dialog')
}

async function confirm(name: RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
}

/** The candidates offered, by name: each is a unit Compact in select mode, a radio. */
const offered = () => screen.queryAllByRole('radio').map(r => r.getAttribute('aria-label'))

describe('AssignPicker — candidates share the subject’s container', () => {
  test('signed in, a pilot in a Campaign is offered only that Campaign’s crawlers', async () => {
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="crawler"
        store={makeStore({ crawlers })}
      />
    )
    await open(/assign crawler to pilot/i)
    expect(offered()).toEqual(['Campaign Crawler'])
  })

  test('signed in, a pilot in your shelves is offered only the Training Bay’s crawlers', async () => {
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={SHELF}
        pick="crawler"
        store={makeStore({ crawlers })}
      />
    )
    await open(/assign crawler to pilot/i)
    expect(offered()).toEqual(['Shelf Crawler'])
  })

  test('signed out there is one pile, so nothing is filtered', async () => {
    inMode(
      SIGNED_OUT,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="crawler"
        store={makeStore({ crawlers })}
      />
    )
    await open(/assign crawler to pilot/i)
    expect(offered()).toEqual(['Campaign Crawler', 'Other Campaign Crawler', 'Shelf Crawler'])
  })

  test('each candidate is its unit Compact in select mode, its readings as chips', async () => {
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="crawler"
        store={makeStore({ crawlers })}
      />
    )
    await open(/assign crawler to pilot/i)
    const group = screen.getByRole('radiogroup', { name: 'Assign Pilot to Crawler' })
    const row = within(group).getByRole('radio', { name: 'Campaign Crawler' })
    expect(row.getAttribute('aria-checked')).toBe('false')
    // Label first: `TL | 2`.
    expect(within(row).getByText('TL')).toBeTruthy()
    expect(within(row).getByText('2')).toBeTruthy()
    fireEvent.click(row)
    expect(row.getAttribute('aria-checked')).toBe('true')
  })

  test('mechs and pilots are scoped the same way', async () => {
    const store = makeStore({
      pilots: [pilot('p-game', 'Yara', 'g1'), pilot('p-shelf', 'Dag', null)],
      mechs: [mech('m-game', 'Iron Fist', 'g1'), mech('m-shelf', 'Rust Bucket', null)]
    })
    const { unmount } = inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="mech"
        store={store}
      />
    )
    await open(/assign mech to pilot/i)
    // In a Game, your own Training Bay mech is offered too, to move in first.
    expect(offered()).toEqual(['Iron Fist', 'Rust Bucket'])
    expect(screen.getByText('From your Training Bay')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Rust Bucket' }))
    expect(screen.getByText('Move into this Campaign and assign')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Iron Fist' }))
    expect(screen.queryByText('Move into this Campaign and assign')).toBeNull()
    unmount()

    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'mech', id: 'm1' }}
        container={SHELF}
        pick="pilot"
        store={store}
      />
    )
    await open(/assign pilot to mech/i)
    // In the Training Bay, your own pilot in a Game is offered too: the mech
    // follows them into it.
    expect(offered()).toEqual(['p-shelf-callsign', 'p-game-callsign'])
    expect(screen.getByText('In your Campaigns')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'p-game-callsign' }))
    expect(screen.getByText('Move into their Campaign and assign')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'p-shelf-callsign' }))
    expect(screen.queryByText('Move into their Campaign and assign')).toBeNull()
  })

  test('a Training Bay Mech is not offered a crewmate’s Pilot, nor a crawler in a Campaign', async () => {
    const held: Record<string, string | null> = { 'p-theirs': 'u-other', 'p-mine': 'u-me' }
    const store = makeStore({
      pilots: [pilot('p-theirs', 'Razor', 'g1'), pilot('p-mine', 'Hotdog', 'g1')],
      crawlers,
      holders: { me: 'u-me', of: (_kind, id) => held[id] }
    })
    const { unmount } = inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'mech', id: 'm1' }}
        container={SHELF}
        pick="pilot"
        store={store}
      />
    )
    await open(/assign pilot to mech/i)
    expect(offered()).toEqual(['p-mine-callsign'])
    unmount()

    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'mech', id: 'm1' }}
        container={SHELF}
        pick="crawler"
        store={store}
      />
    )
    await open(/assign crawler to mech/i)
    expect(offered()).toEqual(['Shelf Crawler'])
  })

  test('a Mech in a Campaign is offered only the Pilots it may take, and its note says so (r5 B16)', async () => {
    const held: Record<string, string | null> = {
      'p-razor': 'u-other', // a crewmate's
      'p-free': null, // nobody's, no mech
      'p-flown': null, // nobody's, in a mech nobody holds
      'p-mine': 'u-me',
      'm-free': null
    }
    const store = makeStore({
      pilots: [
        pilot('p-razor', 'Razor', 'g1'),
        pilot('p-free', 'Free', 'g1'),
        pilot('p-flown', 'Flown', 'g1'),
        pilot('p-mine', 'Hotdog', 'g1')
      ],
      softLinks: [
        {
          id: 'l1',
          type: 'mech-to-pilot',
          from: { type: 'mech', id: 'm-free' },
          to: { type: 'pilot', id: 'p-flown' },
          createdAt: FIXTURE_NOW
        } as SoftLink
      ],
      holders: { me: 'u-me', of: (_kind, id) => held[id] }
    })
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'mech', id: 'm1' }}
        container={GAME}
        pick="pilot"
        store={store}
      />
    )
    await open(/assign pilot to mech/i)
    expect(offered()).toEqual(['p-free-callsign', 'p-mine-callsign'])
    expect(screen.getByText(/^Your Pilots and this Campaign’s unassigned ones\./)).toBeTruthy()
  })

  test('says where it looked when nothing qualifies', async () => {
    const empty = makeStore({ crawlers: [crawler('c-other', 'Elsewhere', 'g2')] })
    const { unmount } = inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="crawler"
        store={empty}
      />
    )
    await open(/assign crawler to pilot/i)
    expect(screen.getByText('No crawlers in this Campaign yet.')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: /confirm crawler assignment/i }) as HTMLButtonElement)
        .disabled
    ).toBe(true)
    unmount()

    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'mech', id: 'm1' }}
        container={SHELF}
        pick="crawler"
        store={empty}
      />
    )
    await open(/assign crawler to mech/i)
    // "your shelf", never "My Stuff", in anything a player reads.
    expect(screen.getByText('No crawlers in your Training Bay.')).toBeTruthy()
  })

  test('the slot’s occupant is not offered back, and the trigger says Change', async () => {
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={GAME}
        pick="crawler"
        filled
        exclude={['c-game']}
        store={makeStore({ crawlers })}
      />
    )
    expect(screen.queryByRole('button', { name: /assign crawler/i })).toBeNull()
    await open(/change crawler for this pilot/i)
    // The only crawler here is already this pilot's: "other", not "none".
    expect(offered()).toEqual([])
    expect(screen.getByText('No other crawlers in this Campaign.')).toBeTruthy()
  })

  test('Add Crew leaves out pilots already aboard', async () => {
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'crawler', id: 'c-game' }}
        container={GAME}
        pick="pilot"
        exclude={['p-aboard']}
        store={makeStore({
          pilots: [pilot('p-aboard', 'Yara', 'g1'), pilot('p-new', 'Dag', 'g1')]
        })}
      />
    )
    await open(/add crew/i)
    expect(offered()).toEqual(['p-new-callsign'])
  })
})

describe('AssignPicker — the link points the way the schema says', () => {
  const cases = [
    {
      name: 'pilot sheet, Assign Mech: the picked mech flies the pilot',
      subject: { type: 'pilot', id: 'p1' },
      pick: 'mech',
      trigger: /assign mech to pilot/i,
      confirmName: /confirm mech assignment/i,
      store: { mechs: [mech('m1', 'Iron Fist')] },
      expected: { from: { type: 'mech', id: 'm1' }, to: { type: 'pilot', id: 'p1' } },
      type: 'mech-to-pilot'
    },
    {
      name: 'pilot sheet, Assign Crawler: the pilot crews it',
      subject: { type: 'pilot', id: 'p1' },
      pick: 'crawler',
      trigger: /assign crawler to pilot/i,
      confirmName: /confirm crawler assignment/i,
      store: { crawlers: [crawler('c1', 'Iron Tortoise')] },
      expected: { from: { type: 'pilot', id: 'p1' }, to: { type: 'crawler', id: 'c1' } },
      type: 'pilot-to-crawler'
    },
    {
      name: 'mech sheet, Assign Pilot: the mech carries them',
      subject: { type: 'mech', id: 'm1' },
      pick: 'pilot',
      trigger: /assign pilot to mech/i,
      confirmName: /confirm pilot assignment/i,
      store: { pilots: [pilot('p1', 'Yara')] },
      expected: { from: { type: 'mech', id: 'm1' }, to: { type: 'pilot', id: 'p1' } },
      type: 'mech-to-pilot'
    },
    {
      name: 'mech sheet, Assign Crawler: the mech docks by its own link',
      subject: { type: 'mech', id: 'm1' },
      pick: 'crawler',
      trigger: /assign crawler to mech/i,
      confirmName: /confirm crawler assignment/i,
      store: { crawlers: [crawler('c1', 'Iron Tortoise')] },
      expected: { from: { type: 'mech', id: 'm1' }, to: { type: 'crawler', id: 'c1' } },
      type: 'mech-to-crawler'
    },
    {
      name: 'crawler sheet, Add Crew: the picked pilot crews it',
      subject: { type: 'crawler', id: 'c1' },
      pick: 'pilot',
      trigger: /add crew/i,
      confirmName: /confirm crew assignment/i,
      store: { pilots: [pilot('p1', 'Yara')] },
      expected: { from: { type: 'pilot', id: 'p1' }, to: { type: 'crawler', id: 'c1' } },
      type: 'pilot-to-crawler'
    },
    {
      name: 'crawler sheet, Assign Mech: the picked mech is assigned',
      subject: { type: 'crawler', id: 'c1' },
      pick: 'mech',
      trigger: /assign mech/i,
      confirmName: /confirm mech assignment/i,
      store: { mechs: [mech('m1', 'Iron Fist')] },
      expected: { from: { type: 'mech', id: 'm1' }, to: { type: 'crawler', id: 'c1' } },
      type: 'mech-to-crawler'
    }
  ] as const

  for (const c of cases) {
    test(c.name, async () => {
      const store = makeStore(c.store)
      const onAssigned = mock(() => {})
      inMode(
        CONNECTED,
        <AssignPicker
          subject={c.subject}
          container={SHELF}
          pick={c.pick}
          store={store}
          onAssigned={onAssigned}
        />
      )
      await open(c.trigger)
      fireEvent.click(screen.getByRole('radio'))
      await confirm(c.confirmName)

      expect(store.create).toHaveBeenCalledWith('softLink', { ...c.expected, type: c.type })
      expect(onAssigned).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  }

  test('confirm stays off until a candidate is picked', async () => {
    const store = makeStore({ crawlers: [crawler('c1', 'Iron Tortoise')] })
    inMode(
      SIGNED_OUT,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={SHELF}
        pick="crawler"
        store={store}
      />
    )
    await open(/assign crawler to pilot/i)
    const button = () =>
      screen.getByRole('button', { name: /confirm crawler assignment/i }) as HTMLButtonElement
    expect(button().disabled).toBe(true)
    await confirm(/confirm crawler assignment/i)
    expect(store.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio'))
    expect(button().disabled).toBe(false)
  })

  test('cancel closes without writing', async () => {
    const store = makeStore({ crawlers: [crawler('c1', 'Iron Tortoise')] })
    inMode(
      SIGNED_OUT,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={SHELF}
        pick="crawler"
        store={store}
      />
    )
    await open(/assign crawler to pilot/i)
    fireEvent.click(screen.getByRole('radio'))
    await confirm(/^cancel$/i)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(store.create).not.toHaveBeenCalled()
  })
})

describe('AssignPicker — a refusal is shown in the dialog', () => {
  async function pickAndConfirm(create: CreateFn) {
    const store = makeStore({ crawlers: [crawler('c1', 'Iron Tortoise')], create })
    inMode(
      CONNECTED,
      <AssignPicker
        subject={{ type: 'pilot', id: 'p1' }}
        container={SHELF}
        pick="crawler"
        store={store}
      />
    )
    await open(/assign crawler to pilot/i)
    fireEvent.click(screen.getByRole('radio'))
    await confirm(/confirm crawler assignment/i)
  }

  test('the store’s cross-container refusal, in its own words', async () => {
    await pickAndConfirm(async () => {
      throw new LinkRefused(CROSS_CONTAINER_REFUSAL)
    })
    expect(screen.getByText(CROSS_CONTAINER_REFUSAL)).toBeTruthy()
    // Still open: the player is told where they asked.
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  test('a server refusal, in the server’s words', async () => {
    await pickAndConfirm(async () => {
      throw new RoomDeclined('Only the owner of that mech can reassign it.')
    })
    expect(screen.getByText('Only the owner of that mech can reassign it.')).toBeTruthy()
  })

  test('a defect is not shown raw', async () => {
    const raw = 'entities.upsertSoftLink failed [request x]'
    await pickAndConfirm(async () => {
      throw new Error(raw)
    })
    expect(screen.queryByText(raw)).toBeNull()
    expect(screen.getByText(/could not be saved/i)).toBeTruthy()
  })
})
