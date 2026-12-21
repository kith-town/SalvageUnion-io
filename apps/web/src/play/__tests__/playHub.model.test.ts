import { describe, expect, test } from 'bun:test'
import type { CrewSources } from '../playHub.model'
import { gameChips, gameCrew, gameDoors, pairedCrew } from '../playHub.model'

/** The Play hub's Your Games: a Game's Compact, its chips and its doors (ADR-052 §4). */

const GAME = { _id: 'g1', name: 'The Rust Belt Run', mediator: false }

describe('its chips', () => {
  test('Session live follows your role while a group session runs', () => {
    expect(
      gameChips({ mediator: false, live: true, here: 0, downtime: undefined }).map(c => c.label)
    ).toEqual(['Player', 'Session live'])
  })

  test('your role, how many are here, and the Downtime step', () => {
    expect(
      gameChips({ mediator: false, here: 3, downtime: { running: true, stepIndex: 3 } })
    ).toEqual([
      { key: 'role', label: 'Player' },
      { key: 'here', label: '3 here' },
      { key: 'downtime', label: 'Downtime', value: 'Step 4' }
    ])
  })

  test('nobody here and no Downtime: the role alone', () => {
    expect(
      gameChips({ mediator: true, here: 0, downtime: { running: false, stepIndex: null } })
    ).toEqual([{ key: 'role', label: 'Mediator' }])
    expect(gameChips({ mediator: true, here: 0, downtime: undefined })).toEqual([
      { key: 'role', label: 'Mediator' }
    ])
  })

  test('a Downtime with no step yet is named alone', () => {
    expect(
      gameChips({ mediator: false, here: 0, downtime: { running: true, stepIndex: null } })[1]
    ).toEqual({ key: 'downtime', label: 'Downtime' })
  })
})

describe('its doors', () => {
  const MEDIATE = {
    label: 'Mediate',
    href: '/campaigns/g1/mediate',
    ariaLabel: 'Mediate The Rust Belt Run'
  }
  const BONESAW = {
    label: 'Open table',
    href: '/pilots/p1/play',
    ariaLabel: 'Open table as Bonesaw in The Rust Belt Run'
  }

  const PREP = {
    label: 'Prep',
    href: '/campaigns/g1/prep',
    ariaLabel: 'Prep for The Rust Belt Run'
  }

  const START = {
    label: 'Start session',
    href: '/campaigns/g1/mediate',
    ariaLabel: 'Start session of The Rust Belt Run',
    start: true
  }

  test('a Mediator who also plays gets their door, then their pilot', () => {
    // MD4-13: Start session was the only way in, and it told the whole table.
    expect(gameDoors({ ...GAME, mediator: true }, [{ id: 'p1', name: 'Bonesaw' }], false)).toEqual([
      START,
      MEDIATE,
      PREP,
      BONESAW
    ])
    // Before the room answers, Mediate: never a Start that cannot be pressed.
    expect(gameDoors({ ...GAME, mediator: true }, [{ id: 'p1', name: 'Bonesaw' }])).toEqual([
      MEDIATE,
      PREP,
      BONESAW
    ])
  })

  test('a Mediator with no pilot there gets their doors alone', () => {
    expect(gameDoors({ ...GAME, mediator: true }, [], true)).toEqual([MEDIATE, PREP])
  })

  test('a player is offered neither Mediate nor Prep', () => {
    const labels = gameDoors(GAME, [{ id: 'p1', name: 'Bonesaw' }], false).map(d => d.label)
    expect(labels).toEqual(['Open table'])
  })

  test('a player gets a door for every pilot of theirs, told apart by callsign', () => {
    expect(
      gameDoors(GAME, [
        { id: 'p1', name: 'Bonesaw' },
        { id: 'p2', name: 'Driftwood' }
      ])
    ).toEqual([
      { ...BONESAW, label: 'Open table · Bonesaw' },
      {
        label: 'Open table · Driftwood',
        href: '/pilots/p2/play',
        ariaLabel: 'Open table as Driftwood in The Rust Belt Run'
      }
    ])
  })

  test('none with no pilot of yours there', () => {
    expect(gameDoors(GAME, [])).toEqual([])
  })

  test('once a session is live: Mediate, and the seat’s door reads Join session (r3 H3)', () => {
    expect(gameDoors({ ...GAME, mediator: true }, [{ id: 'p1', name: 'Bonesaw' }], true)).toEqual([
      MEDIATE,
      PREP,
      {
        label: 'Join session',
        href: '/pilots/p1/play',
        ariaLabel: 'Join session as Bonesaw in The Rust Belt Run'
      }
    ])
  })
})

describe('its crew', () => {
  type Pilot = CrewSources['pilots'][number]
  type Mech = CrewSources['mechs'][number]
  const pilot = (over: Record<string, unknown>): Pilot =>
    ({
      _id: 'p1',
      linkId: 'a-p1',
      appId: 'a-p1',
      ownerId: 'u1',
      name: 'Rook',
      currentHP: null,
      maxHP: 10,
      currentAP: null,
      maxAP: 5,
      boarded: false,
      mechId: null,
      ...over
    }) as Pilot
  const mech = (over: Record<string, unknown>): Mech =>
    ({
      _id: 'm1',
      linkId: 'a-m1',
      appId: 'a-m1',
      ownerId: 'u1',
      name: 'Spectrum',
      currentSP: 6,
      maxSP: 9,
      currentEP: null,
      maxEP: 5,
      currentHeat: 0,
      maxHeat: 9,
      ...over
    }) as Mech
  const crawler = (id: string, name: string) => ({ _id: id, appId: `a-${id}`, body: { name } })

  test('the primary crawler first, then each pilot paired with its mech, then spare mechs', () => {
    const crew = gameCrew({
      crawlers: [crawler('c2', 'Second Wind'), crawler('c1', 'Big Sal')],
      primaryCrawlerId: 'c1',
      pilots: [
        pilot({ boarded: true, mechId: 'a-m1' }),
        pilot({ _id: 'p2', linkId: 'a-p2', name: 'Vesper' })
      ],
      mechs: [mech({}), mech({ _id: 'm2', linkId: 'a-m2', name: 'Thresher' })]
    })
    expect(crew.map(u => [u.kind, u.name])).toEqual([
      ['crawler', 'Big Sal'],
      ['crawler', 'Second Wind'],
      // Boarded: the mech's Mini, still under the pilot's name.
      ['mech', 'Rook'],
      ['pilot', 'Vesper'],
      ['mech', 'Thresher']
    ])
    expect(crew[2]?.readings).toEqual([
      { label: 'SP', value: '6/9' },
      { label: 'EP', value: '5/5' },
      { label: 'Heat', value: '0/9' }
    ])
    expect(crew[2]?.relations?.[0]?.param).toBe('Spectrum')
    expect(crew[3]?.href).toBe('/pilots/a-p2')
  })

  test('the viewer’s own pilot first, marked Yours (r7 C11)', () => {
    const crew = gameCrew(
      {
        crawlers: [crawler('c1', 'Big Sal')],
        primaryCrawlerId: 'c1',
        pilots: [
          pilot({ ownerId: 'u2', name: 'Vesper', _id: 'p2', linkId: 'a-p2' }),
          pilot({ boarded: true, mechId: 'a-m1' })
        ],
        mechs: [mech({}), mech({ _id: 'm2', linkId: 'a-m2', ownerId: 'u1', name: 'Thresher' })]
      },
      'u1'
    )
    expect(crew.map(u => [u.kind, u.name])).toEqual([
      ['mech', 'Rook'],
      ['crawler', 'Big Sal'],
      ['pilot', 'Vesper'],
      // A spare mech of theirs is no pilot: it keeps its place.
      ['mech', 'Thresher']
    ])
    expect(crew[0]?.relations?.map(r => r.name)).toEqual(['Mech', 'Yours'])
    expect(crew.slice(1).some(u => u.relations?.some(r => r.key === 'yours'))).toBe(false)
  })

  // r8 C5 (LG8-09): a pregen's spare, taken and boarded by another player, shows once, under them.
  test('a Mech taken from a pregen is listed under its new Pilot only', () => {
    const crew = pairedCrew({
      pilots: [
        pilot({ _id: 'hotdog', linkId: 'a-hotdog', ownerId: null, name: 'Hotdog', mechId: 'a-m1' }),
        pilot({
          _id: 'p2',
          linkId: 'a-p2',
          ownerId: 'u2',
          name: 'Magpie',
          boarded: true,
          mechId: 'a-m1'
        })
      ],
      mechs: [mech({ ownerId: 'u2', name: 'Mazona' })]
    })
    expect(crew.map(c => [c.unit.kind, c.unit.name])).toEqual([
      ['pilot', 'Hotdog'],
      ['mech', 'Magpie']
    ])
    // Hotdog is on foot with no Mech: Mazona is Magpie's alone.
    expect(crew[0]?.unit.relations ?? []).toEqual([])
  })

  // r8 C8 (LG8-19): unassigned spares are the Mediator's to hand out.
  test('a plain player’s card leaves out the spares nobody holds', () => {
    const sources = {
      crawlers: [],
      primaryCrawlerId: null,
      pilots: [pilot({}), pilot({ _id: 'p9', linkId: 'a-p9', ownerId: null, name: 'Spare' })],
      mechs: [mech({ _id: 'm9', linkId: 'a-m9', ownerId: null, name: 'Loose' })]
    }
    expect(gameCrew(sources, 'u1', false).map(u => u.name)).toEqual(['Rook'])
    expect(gameCrew(sources, 'u1', true).map(u => u.name)).toEqual(['Rook', 'Spare', 'Loose'])
  })

  test('a member’s own: each unit carries whose it is', () => {
    const crew = pairedCrew({
      pilots: [pilot({ mechId: 'a-m1' })],
      mechs: [mech({}), mech({ _id: 'm3', linkId: 'a-m3', ownerId: 'u2', name: 'Kite' })]
    })
    expect(crew.map(c => [c.ownerId, c.unit.name])).toEqual([
      ['u1', 'Rook'],
      ['u2', 'Kite']
    ])
  })
})

describe('where the campaign is (r7 C11)', () => {
  test('proposals open, last played and the next plan, before the channel', () => {
    expect(
      gameChips({
        mediator: false,
        here: 0,
        downtime: undefined,
        channel: '#salvage-run',
        pending: 2,
        played: '3 days ago',
        next: 'Sat 28 Nov'
      })
    ).toEqual([
      { key: 'role', label: 'Player' },
      { key: 'pending', label: 'Proposals', value: '2 pending' },
      { key: 'played', label: 'Last played', value: '3 days ago' },
      { key: 'next', label: 'Next', value: 'Sat 28 Nov' },
      { key: 'channel', label: '#salvage-run' }
    ])
  })

  test('none of them when nothing is open, played or planned', () => {
    expect(
      gameChips({ mediator: true, here: 0, downtime: undefined, pending: 0, played: null })
    ).toEqual([{ key: 'role', label: 'Mediator' }])
  })
})

describe('its channel chip', () => {
  test('a bound channel lists last, by its name', () => {
    expect(
      gameChips({ mediator: true, here: 0, downtime: undefined, channel: '#salvage-run' })
    ).toEqual([
      { key: 'role', label: 'Mediator' },
      { key: 'channel', label: '#salvage-run' }
    ])
  })
})
