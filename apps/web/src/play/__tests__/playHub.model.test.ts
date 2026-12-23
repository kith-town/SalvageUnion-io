import { describe, expect, test } from 'bun:test'
import type { CrewSources } from '../playHub.model'
import { crewPortraits, gameChips, gameDoors, homeCrawler } from '../playHub.model'

/** The Play hub's Your Games: a Game's card, its chips and its doors (ADR-052 §4). */

const GAME = { _id: 'g1', name: 'The Rust Belt Run', mediator: false }

describe('its chips', () => {
  test('Session live while a group session runs', () => {
    expect(gameChips({ live: true, here: 0, downtime: undefined }).map(c => c.label)).toEqual([
      'Session live'
    ])
  })

  test('how many are here, and the Downtime step', () => {
    expect(gameChips({ here: 3, downtime: { running: true, stepIndex: 3 } })).toEqual([
      { key: 'here', label: '3 here' },
      { key: 'downtime', label: 'Downtime', value: 'Step 4' }
    ])
  })

  test('nobody here and no Downtime: no chip', () => {
    expect(gameChips({ here: 0, downtime: { running: false, stepIndex: null } })).toEqual([])
    expect(gameChips({ here: 0, downtime: undefined })).toEqual([])
  })

  test('a Downtime with no step yet is named alone', () => {
    expect(gameChips({ here: 0, downtime: { running: true, stepIndex: null } })[0]).toEqual({
      key: 'downtime',
      label: 'Downtime'
    })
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
  const crew = (
    sources: Partial<CrewSources>,
    ...rest: [viewerId?: string | null, runsTable?: boolean]
  ) => crewPortraits({ rows: [], pilots: [], mechs: [], ...sources }, ...rest)

  test('each pilot by name, with the Mech they fly, their picture and their sheet', () => {
    const photo = { kind: 'url', url: 'https://example.com/rook.png' }
    const listed = crew({
      rows: [{ _id: 'a-p1', body: { photo, classRef: 'hauler' } }],
      pilots: [
        pilot({ boarded: true, mechId: 'a-m1' }),
        pilot({ _id: 'p2', linkId: 'a-p2', name: 'Vesper' })
      ],
      mechs: [mech({}), mech({ _id: 'm2', linkId: 'a-m2', name: 'Thresher' })]
    })
    expect(listed.map(p => [p.name, p.mech, p.href, p.classRef])).toEqual([
      ['Rook', 'Spectrum', '/pilots/a-p1', 'hauler'],
      ['Vesper', undefined, '/pilots/a-p2', undefined]
    ])
    // Aboard, the Mech's SP says it is Down too.
    expect(listed[0]?.readings).toEqual([
      { label: 'HP', value: '10/10' },
      { label: 'SP', value: '6/9' }
    ])
    expect(listed[1]?.readings).toEqual([{ label: 'HP', value: '10/10' }])
  })

  test('the viewer’s own pilot first (r7 C11)', () => {
    const pilots = [pilot({ ownerId: 'u2', name: 'Vesper', _id: 'p2', linkId: 'a-p2' }), pilot({})]
    expect(crew({ pilots }, 'u1').map(p => p.name)).toEqual(['Rook', 'Vesper'])
    expect(crew({ pilots }).map(p => p.name)).toEqual(['Vesper', 'Rook'])
  })

  // r8 C5 (LG8-09): a pregen's spare, taken and boarded by another player, shows once, under them.
  test('a Mech taken from a pregen is listed under its new Pilot only', () => {
    const listed = crew({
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
    expect(listed.map(p => [p.name, p.mech])).toEqual([
      ['Hotdog', undefined],
      ['Magpie', 'Mazona']
    ])
  })

  // r8 C8 (LG8-19): unassigned spares are the Mediator's to hand out.
  test('a plain player’s card leaves out the pilots nobody holds', () => {
    const pilots = [pilot({}), pilot({ _id: 'p9', linkId: 'a-p9', ownerId: null, name: 'Spare' })]
    expect(crew({ pilots }, 'u1', false).map(p => p.name)).toEqual(['Rook'])
    expect(crew({ pilots }, 'u1', true).map(p => p.name)).toEqual(['Rook', 'Spare'])
  })

  test('its home is the primary crawler, else the first, else none', () => {
    const crawlers = [
      { _id: 'c2', appId: 'a-c2', body: { name: 'Second Wind' } },
      { _id: 'c1', appId: 'a-c1', body: { name: 'Big Sal' } }
    ]
    expect(homeCrawler({ crawlers, primaryCrawlerId: 'c1' })).toEqual({
      name: 'Big Sal',
      href: '/crawlers/a-c1'
    })
    expect(homeCrawler({ crawlers, primaryCrawlerId: null })?.name).toBe('Second Wind')
    expect(homeCrawler({ crawlers: [], primaryCrawlerId: null })).toBeNull()
  })
})

describe('where the campaign is (r7 C11)', () => {
  test('proposals open, last played and the next plan, before the channel', () => {
    expect(
      gameChips({
        here: 0,
        downtime: undefined,
        channel: '#salvage-run',
        pending: 2,
        played: '3 days ago',
        next: 'Sat 28 Nov'
      })
    ).toEqual([
      { key: 'pending', label: 'Proposals', value: '2 pending' },
      { key: 'played', label: 'Last played', value: '3 days ago' },
      { key: 'next', label: 'Next', value: 'Sat 28 Nov' },
      { key: 'channel', label: '#salvage-run' }
    ])
  })

  test('none of them when nothing is open, played or planned', () => {
    expect(gameChips({ here: 0, downtime: undefined, pending: 0, played: null })).toEqual([])
  })
})

describe('its channel chip', () => {
  test('a bound channel lists last, by its name', () => {
    expect(gameChips({ here: 0, downtime: undefined, channel: '#salvage-run' })).toEqual([
      { key: 'channel', label: '#salvage-run' }
    ])
  })
})
