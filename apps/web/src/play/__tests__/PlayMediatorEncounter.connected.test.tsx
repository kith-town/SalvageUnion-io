/**
 * An encounter running on the Mediator's Opposition (ADR-059 §5), the surface
 * behind the `encounterSheet` flag: its groups sit together with one Reaction
 * and one Morale roll each, Morale due shows when the book calls for a check
 * (Core Book p.268) and is never rolled for the Mediator, each held-back wave
 * has Bring in, and running one asks for waves.
 *
 * A unit test builds for production, where every flag is off, so `flags` is
 * replaced here with the real module and that flag on (`EncounterSheet.test`
 * says why the capture comes first and the restore after).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { QueryAnswers } from '../../components/__tests__/serverMock'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import {
  acts,
  answerActs,
  closeRooms,
  openRooms,
  serveReads
} from '../../replica/__tests__/fakeRooms'
import { MEDIATOR_MEMBERS, MEDIATOR_SEATS, mediatorCrewAt, TABLE_HERE } from './mediatorFixture'

/** What the Game's room was sent, by name. */
const sent = acts
/** Its names, less the roll's own row on the Game's log, which lands after the write. */
const tray = () => sent.map(s => s.name).filter(n => n !== 'changeLog.appendChangeLog')

const serverMocks = await installServerMocks({
  also: { '../../play/useGamePresence': () => ({ useGamePresence: () => TABLE_HERE }) }
})

// Capture before mocking: a module namespace is a live view.
const realFlags = { ...(await import('../../lib/flags')) }
mock.module('../../lib/flags', () => ({ ...realFlags, flagOn: () => true }))

afterAll(async () => {
  mock.module('../../lib/flags', () => realFlags)
  serverMocks.restore()
  const { flagOn } = await import('../../lib/flags')
  if (flagOn('encounterSheet')) throw new Error('flags were not restored')
})

const { PlayMediatorCockpit } = await import('../PlayMediatorCockpit')
const { SyncContext } = await import('../../replica/syncContext')
const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
const { clearPlayRolls } = await import('../playRolls.model')
const { useEncounters } = await import('../../replica/collections')
const { withSignedInBackend } = await import('../../replica/__tests__/signedInBackend')

withSignedInBackend()

beforeAll(async () => {
  await hydrateStores()
})

beforeEach(() => {
  openRooms(GAME)
  answerActs(({ name }) =>
    name === 'mediator.runEncounter' || name === 'mediator.bringInWave' ? { added: 1 } : null
  )
})

afterEach(() => {
  cleanup()
  closeRooms()
  clearPlayRolls()
})

const GAME = 'g-rust'
const STAMP = '2026-10-26T00:00:00.000Z'
const BAND = { id: 'band', name: 'Raider Band' }

const raider = (id: string, name: string, currentHp: number, extra = {}) => ({
  _id: id,
  body: {
    name,
    refSchema: 'npcs',
    refSlug: 'raider',
    currentHp,
    maxHp: 3,
    statKind: 'hp',
    group: BAND,
    ...extra
  }
})

/** Two of the Band down, one standing; a Mule at half its SP; a Raider alone. */
const TRAY = [
  raider('n-1', 'Raider', 0),
  raider('n-2', 'Raider 2', 0),
  raider('n-3', 'Raider 3', 3),
  {
    _id: 'n-mule',
    body: {
      name: 'Mule',
      refSchema: 'chassis',
      refSlug: 'mule',
      currentHp: 6,
      maxHp: 12,
      statKind: 'sp'
    }
  },
  {
    _id: 'n-loner',
    body: { name: 'Loner', refSchema: 'npcs', refSlug: 'raider', currentHp: 3, maxHp: 3 }
  }
]

const RUNNING = {
  encounterId: 'enc-1',
  name: 'Ambush',
  tables: [],
  notes: '',
  groups: [
    { id: 'band', name: 'Raider Band', wave: 1 },
    { id: 'snipers', name: 'Gantry snipers', wave: 2 }
  ],
  held: [
    {
      id: 'o4',
      refSchema: 'npcs',
      refSlug: 'raider',
      refName: 'Raider',
      name: 'Sniper',
      maxHp: 3,
      statKind: 'hp',
      groupId: 'snipers'
    }
  ],
  startedAt: STAMP
}

function answers(over: QueryAnswers = {}): QueryAnswers {
  return {
    'games.members': MEDIATOR_MEMBERS,
    'crew.vitals': mediatorCrewAt(),
    'seats.forGame': MEDIATOR_SEATS,
    'games.listing': {
      pilots: [],
      mechs: [],
      npcs: [],
      softLinks: [],
      crawlers: [],
      primaryCrawlerId: null
    },
    'scenes.current': { conditions: [], hours: 0 },
    'downtime.state': { running: false, stepIndex: null, completedBy: [], upkeepSpent: false },
    'mediator.npcs': TRAY,
    'mediator.amMediator': true,
    'mediator.patterns': [],
    'mediator.running': RUNNING,
    'salvageAreas.here': null,
    'ops.sent': [],
    'changeLog.alerts': [],
    'changeLog.rolls': [],
    'channelBindings.current': null,
    'games.listMine': [],
    'safety.stopSign': null,
    'account.me': { _id: 'u-gm', displayName: 'GM', avatarUrl: null, email: null },
    'plan.get': null,
    ...over
  }
}

async function renderCockpit(over: QueryAnswers = {}) {
  const all = answers(over)
  setQueryAnswers(all)
  serveReads(GAME, all)
  await act(async () => {
    render(
      <SyncContext.Provider value={{ status: 'live', canWrite: true, outdated: false }}>
        <PlayMediatorCockpit gameId={GAME} gameName="The Rust Belt Run" />
      </SyncContext.Provider>
    )
  })
}

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el)
  })
}

const named = (name: string | RegExp) => screen.getByRole('button', { name })

describe('groups on the tray', () => {
  test('a group sits together, says how many are down, and its Morale is due', async () => {
    await renderCockpit()
    const group = screen.getByRole('heading', { name: 'Raider Band' }).closest('li')
    if (!(group instanceof HTMLElement)) throw new Error('no group')
    const inside = within(group)
    expect(inside.getByText('2 of 3 down')).toBeTruthy()
    expect(inside.getByText('Morale due')).toBeTruthy()
    const members = inside.getByRole('list', { name: 'Raider Band: its members' })
    expect(within(members).getAllByRole('region')).toHaveLength(3)
    // Nothing was rolled for the Mediator.
    expect(sent).toEqual([])
    // A Reaction is the group's one roll: no member's menu offers its own.
    const more = within(members).getAllByRole('button', { name: /^More/ }).at(-1)
    if (!more) throw new Error('no menu')
    await click(more)
    expect(screen.getByRole('menuitem', { name: 'Roll Morale' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Roll Reaction' })).toBeNull()
  })

  test('one Reaction roll for the whole group is sent for its members', async () => {
    await renderCockpit()
    await click(named('Roll Reaction for Raider Band'))
    await waitFor(() => expect(tray()).toEqual(['mediator.recordGroupRoll']))
    expect(sent[0]).toMatchObject({ gameId: GAME })
    expect(sent[0]?.args).toMatchObject({
      groupId: 'band',
      roll: { table: 'reaction' }
    })
  })

  test('a group roll reads on the group as its own table', async () => {
    const rolled = {
      table: 'reaction',
      roll: 4,
      label: 'Hostile',
      value: 'They threaten.',
      rolledAt: STAMP
    }
    await renderCockpit({
      'mediator.npcs': TRAY.map(row =>
        row._id === 'n-3' ? { ...row, body: { ...row.body, lastMediatorRoll: rolled } } : row
      )
    })
    expect(screen.getAllByText('Reaction 4 · Hostile').length).toBeGreaterThan(0)
  })

  // r7 C7 (MD7-08): a group's roll reads once, under its header, never again on its members.
  test('a group roll kept on every member reads once', async () => {
    const rolled = {
      table: 'morale',
      roll: 14,
      label: 'Keep Fighting',
      value: 'The NPCs continue.',
      rolledAt: STAMP
    }
    await renderCockpit({
      'mediator.npcs': TRAY.map(row =>
        'group' in row.body ? { ...row, body: { ...row.body, lastMediatorRoll: rolled } } : row
      )
    })
    expect(screen.getAllByText(/Keep Fighting/)).toHaveLength(1)
  })

  test('a Mech at half its SP shows Morale due with Roll; Roll checks it', async () => {
    await renderCockpit()
    const mule = within(screen.getByRole('region', { name: 'Mech: Mule' }))
    expect(mule.getByText('Morale due')).toBeTruthy()
    const loner = within(screen.getByRole('region', { name: 'NPC: Loner' }))
    expect(loner.queryByText('Morale due')).toBeNull()
    await click(mule.getByRole('button', { name: 'Roll Morale for Mule' }))
    await waitFor(() => expect(tray()).toEqual(['mediator.updateNpc']))
    expect(sent[0]?.args).toMatchObject({
      npcId: 'n-mule',
      patch: { lastMediatorRoll: { table: 'morale' } }
    })
  })
})

describe('waves', () => {
  test('each held-back wave names its groups and Bring in brings it', async () => {
    await renderCockpit()
    expect(screen.getByText('Gantry snipers · held')).toBeTruthy()
    await click(named('Bring in wave 2'))
    expect(sent).toEqual([{ gameId: GAME, name: 'mediator.bringInWave', args: { wave: 2 } }])
  })

  test('running an encounter asks for waves', async () => {
    useEncounters.setState({
      encounters: [
        {
          id: 'enc-1',
          schemaVersion: 1,
          name: 'Ambush',
          opposition: [],
          tables: [],
          notes: '',
          createdAt: STAMP,
          updatedAt: STAMP
        }
      ]
    })
    await renderCockpit({ 'mediator.running': null })
    await click(named('Run an encounter'))
    const dialog = within(screen.getByRole('alertdialog', { name: 'Run an encounter' }))
    // r7 C6 (MD7-03): with no session live, running one says it starts it, ticked.
    const tick = dialog.getByRole('checkbox', { name: 'Start the group session too' })
    expect((tick as HTMLInputElement).checked).toBe(true)
    await click(dialog.getByRole('button', { name: 'Run Ambush' }))
    const args = sent.find(s => s.name === 'mediator.runEncounter')?.args
    expect(args).toMatchObject({
      encounter: { id: 'enc-1', name: 'Ambush' },
      clear: false,
      waves: true
    })
    expect(args).not.toHaveProperty('startSession')
    // A test run clears the tick and starts no session.
    sent.length = 0
    await click(named('Run an encounter'))
    const again = within(screen.getByRole('alertdialog', { name: 'Run an encounter' }))
    await click(again.getByRole('checkbox', { name: 'Start the group session too' }))
    await click(again.getByRole('button', { name: 'Run Ambush' }))
    expect(sent.find(s => s.name === 'mediator.runEncounter')?.args).toMatchObject({
      startSession: false
    })
    act(() => useEncounters.setState({ encounters: [] }))
  })

  test('Run an encounter picks the first one not yet run here (r8 B8)', async () => {
    const shelf = (id: string, name: string) => ({
      id,
      schemaVersion: 1 as const,
      name,
      opposition: [],
      tables: [],
      notes: '',
      createdAt: STAMP,
      updatedAt: STAMP
    })
    useEncounters.setState({
      encounters: [shelf('enc-1', 'Ambush'), shelf('enc-2', 'Spider in the Pass')]
    })
    await renderCockpit({ 'mediator.running': null, 'mediator.ran': ['enc-1'] })
    await click(named('Run an encounter'))
    const dialog = within(screen.getByRole('alertdialog', { name: 'Run an encounter' }))
    expect(
      (dialog.getByRole('radio', { name: /Spider in the Pass/ }) as HTMLInputElement).checked
    ).toBe(true)
    expect(dialog.getByRole('button', { name: 'Run Spider in the Pass' })).toBeTruthy()
    act(() => useEncounters.setState({ encounters: [] }))
  })
})
