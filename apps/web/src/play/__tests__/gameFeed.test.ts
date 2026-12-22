/**
 * The pure halves of what Play reads and writes about the table: how a
 * crewmate's resolve reads (ADR-038 §2), the crew's lines, and the change-log
 * row a Play roll becomes.
 */

import { describe, expect, test } from 'bun:test'
import type { MechStatus } from 'game-domain/rules/crewStatus'
import type { BoardSources } from '../boardMenu.model'
import { rollLogEntry } from '../playRolls.model'
import type { CrewVitals } from '../useGameFeed'
import { crewLines, describeResolve } from '../useGameFeed'

const crush = { ref: 'k', name: 'Crush', activated: false, applied: false }

describe('describeResolve', () => {
  test('the action, then how far it has got', () => {
    expect(describeResolve('Rook', crush)).toBe('Rook is resolving Crush')
    expect(describeResolve('Rook', { ...crush, activated: true })).toBe(
      'Rook is resolving Crush: activated'
    )
    const rolled = { ...crush, activated: true, roll: { roll: 8, band: 'tough' as const } }
    expect(describeResolve('Rook', rolled)).toBe('Rook is resolving Crush: rolled 8, Tough Choice')
    // An action's own table is not the Core Mechanic: no band is claimed for it.
    const own = { ...rolled, roll: { ...rolled.roll, table: 'Escape Hatch' } }
    expect(describeResolve('Rook', own)).toBe('Rook is resolving Crush: rolled 8')
    expect(describeResolve('Rook', { ...rolled, applied: true })).toBe(
      'Rook is resolving Crush: rolled 8, Tough Choice, applied'
    )
  })
})

describe('crewLines', () => {
  const calm = { dead: false, injured: false, ejected: false }
  const sound = {
    destroyed: false,
    shutdown: false,
    overheating: false,
    destroyedSystems: [],
    destroyedModules: []
  }
  const pilot = {
    ownerId: null,
    ownerName: null,
    currentHP: null,
    currentAP: null,
    maxHP: 10,
    maxAP: 5,
    status: calm,
    attention: false
  }
  const mech = {
    ownerId: null,
    ownerName: null,
    currentSP: null,
    currentEP: null,
    currentHeat: null,
    maxSP: 12,
    maxEP: 6,
    maxHeat: 4,
    status: sound,
    attention: false
  }
  const crew: CrewVitals = {
    pilots: [
      {
        ...pilot,
        _id: 'r1',
        appId: 'vex',
        linkId: 'vex',
        name: 'Vex',
        currentHP: 3,
        boarded: true,
        mechId: 'magpie',
        status: { ...calm, injured: true },
        attention: true
      },
      {
        ...pilot,
        _id: 'r2',
        appId: 'rook',
        linkId: 'rook',
        name: 'Rook',
        boarded: false,
        mechId: 'kettle'
      },
      {
        ...pilot,
        _id: 'r4',
        appId: 'wren',
        linkId: 'wren',
        name: 'Wren',
        boarded: false,
        mechId: null,
        status: { ...calm, ejected: true },
        attention: true
      }
    ],
    mechs: [
      {
        ...mech,
        _id: 'r3',
        appId: 'magpie',
        linkId: 'magpie',
        name: 'Magpie',
        currentHeat: 4,
        status: { ...sound, overheating: true, destroyedSystems: ['Heat Sink'] },
        attention: true
      },
      {
        ...mech,
        _id: 'r6',
        appId: 'kettle',
        linkId: 'kettle',
        name: 'Kettle',
        status: { ...sound, destroyed: true },
        attention: true
      }
    ]
  }
  const seats: BoardSources['seats'] = [
    { pilotId: 'vex', mount: { kind: 'boarded', mechId: 'magpie' }, resolving: crush },
    { pilotId: 'rook', mount: { kind: 'foot' }, resolving: null }
  ]

  test('one line per crewmate, this seat first, with their numbers and their problems', () => {
    expect(crewLines(crew, seats, 'rook')).toEqual([
      {
        pilotId: 'rook',
        name: 'Rook',
        self: true,
        hp: '10/10',
        ap: '5/5',
        unit: 'On foot · Kettle parked',
        unitMech: { id: expect.any(String), name: 'Kettle', sp: '12/12', boarded: false },
        // Parked: one line, and its own trouble does not take the row's SP
        // and Heat with it.
        mech: 'Kettle parked, destroyed',
        mechAttention: true,
        problems: [],
        attention: true,
        down: false,
        resolving: null
      },
      {
        pilotId: 'vex',
        name: 'Vex',
        self: false,
        hp: '3/10',
        ap: '5/5',
        unit: 'In Magpie · SP 12/12',
        unitMech: { id: expect.any(String), name: 'Magpie', sp: '12/12', boarded: true },
        mech: 'Magpie · SP 12/12 · Heat 4/4',
        // Boarded, its trouble is the row's problems, not its line.
        mechAttention: false,
        problems: ['Injured', 'Overheating', 'Heat Sink destroyed'],
        attention: true,
        down: false,
        resolving: 'Vex is resolving Crush'
      },
      {
        pilotId: 'wren',
        name: 'Wren',
        self: false,
        hp: '10/10',
        ap: '5/5',
        unit: 'On foot',
        unitMech: null,
        mech: null,
        mechAttention: false,
        problems: ['Ejected'],
        attention: true,
        down: false,
        resolving: null
      }
    ])
  })

  test('at 0 HP, or aboard a mech at 0 SP, a crewmate is Down: flagged, its first problem (r5 A1)', () => {
    const [vex, rook] = crew.pilots
    const [magpie] = crew.mechs
    if (vex === undefined || rook === undefined || magpie === undefined) throw new Error('fixture')
    const down: CrewVitals = {
      pilots: [
        { ...vex, currentHP: 10, status: calm, attention: false },
        { ...rook, currentHP: 0, attention: false }
      ],
      mechs: [{ ...magpie, currentSP: 0, status: sound, attention: false }]
    }
    const lines = crewLines(down, [], null)
    expect(lines.map(l => [l.name, l.down, l.attention, l.problems[0]])).toEqual([
      ['Vex', true, true, 'Down'],
      ['Rook', true, true, 'Down']
    ])
    // An unset vital reads full: not Down.
    const unset = crewLines({ ...down, pilots: [{ ...rook, currentHP: null }] }, [], null)
    expect(unset[0]?.down).toBe(false)
  })

  test('an unreadable maximum shows the stored number, or a dash', () => {
    const blind: CrewVitals = {
      ...crew,
      pilots: [
        {
          ...pilot,
          _id: 'r1',
          appId: 'rook',
          linkId: 'rook',
          name: 'Rook',
          currentHP: 7,
          maxHP: null,
          maxAP: null,
          boarded: false,
          mechId: null
        }
      ]
    }
    expect(crewLines(blind, [], 'rook')[0]).toMatchObject({ hp: '7', ap: '—' })
  })

  test('a parked mech that draws the outline says why', () => {
    const parked = (status: Partial<MechStatus>): CrewVitals => ({
      ...crew,
      pilots: [
        {
          ...pilot,
          _id: 'r2',
          appId: 'rook',
          linkId: 'rook',
          name: 'Rook',
          boarded: false,
          mechId: 'kettle'
        }
      ],
      mechs: [
        {
          ...mech,
          _id: 'r6',
          appId: 'kettle',
          linkId: 'kettle',
          name: 'Kettle',
          status: { ...sound, ...status },
          attention: true
        }
      ]
    })
    const line = (status: Partial<MechStatus>) => crewLines(parked(status), [], 'rook')[0]

    const systems = line({ destroyedSystems: ['Heat Sink'] })
    expect(systems?.mech).toBe('Kettle parked, 1 system destroyed')
    expect(systems?.mechAttention).toBe(true)
    expect(systems?.attention).toBe(true)
    expect(line({ overheating: true })?.mech).toBe('Kettle parked, overheating')
    expect(line({ destroyedModules: ['Cargo Bay', 'Drill'] })?.mech).toBe(
      'Kettle parked, 2 modules destroyed'
    )
  })

  test('a template pre-gen, with no app id, is keyed by its link id', () => {
    // Starter Set rows (`templates.createGame`) carry only a body id; the
    // seats and `mechId` name them by it, and `/sheet/$kind/$id` resolves it.
    const template: CrewVitals = {
      ...crew,
      pilots: [
        {
          ...pilot,
          _id: 'r7',
          appId: 'pregen-pilot',
          linkId: 'pregen-pilot',
          name: 'Pre-gen',
          currentHP: 6,
          boarded: true,
          mechId: 'pregen-mech'
        },
        {
          ...pilot,
          _id: 'r9',
          appId: 'pregen-walker',
          linkId: 'pregen-walker',
          name: 'Walker',
          boarded: false,
          mechId: 'pregen-spare'
        }
      ],
      mechs: [
        {
          ...mech,
          _id: 'r8',
          appId: 'pregen-mech',
          linkId: 'pregen-mech',
          name: 'Starter',
          currentSP: 9,
          currentHeat: 1
        },
        {
          ...mech,
          _id: 'r10',
          appId: 'pregen-spare',
          linkId: 'pregen-spare',
          name: 'Spare'
        }
      ]
    }
    const templateSeats: BoardSources['seats'] = [
      {
        pilotId: 'pregen-pilot',
        mount: { kind: 'boarded', mechId: 'pregen-mech' },
        resolving: crush
      }
    ]
    const [boarded, onFoot] = crewLines(template, templateSeats, 'pregen-pilot')
    expect(boarded).toMatchObject({
      pilotId: 'pregen-pilot',
      self: true,
      hp: '6/10',
      ap: '5/5',
      unit: 'In Starter · SP 9/12',
      mech: 'Starter · SP 9/12 · Heat 1/4',
      resolving: 'Pre-gen is resolving Crush'
    })
    expect(onFoot).toMatchObject({
      pilotId: 'pregen-walker',
      hp: '10/10',
      ap: '5/5',
      unit: 'On foot · Spare parked',
      mech: 'Spare parked',
      mechAttention: false
    })
  })

  test('nothing before the crew arrives', () => {
    expect(crewLines(null, seats, 'rook')).toEqual([])
  })
})

describe('rollLogEntry', () => {
  test("a Campaign row in the bot's shape, tagged as Play's", () => {
    const roll = {
      description: 'Bonesaw · Core Mechanic · 14 · Success',
      result: { kind: 'core' as const, roll: 14, outcome: 'Success' }
    }
    expect(rollLogEntry('g1', roll, 5)).toEqual({
      gameId: 'g1',
      entityType: 'game',
      entityId: 'g1',
      ts: 5,
      kind: 'transaction',
      field: 'roll',
      before: null,
      after: roll,
      source: 'play'
    })
  })
})
