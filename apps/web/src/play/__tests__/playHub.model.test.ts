import { describe, expect, test } from 'bun:test'
import type { CrewSources } from '../playHub.model'
import { crewPortraits, gameChips, homeCrawler } from '../playHub.model'

/** The Campaigns page's cards: their chips and their crew (ADR-052 §4). */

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
  /** The crew as the Game lists it: `flies` is each Pilot's Mech, `bodies` their records. */
  const crew = (
    {
      pilots = [],
      mechs = [],
      flies = {},
      bodies = {}
    }: Partial<Pick<CrewSources, 'pilots' | 'mechs'>> & {
      flies?: Record<string, string>
      bodies?: Record<string, unknown>
    },
    ...rest: [viewerId?: string | null, runsTable?: boolean]
  ) => {
    const row = (u: Pilot | Mech) => {
      const id = u.linkId ?? u._id
      return { _id: id, appId: id, ownerId: u.ownerId, body: bodies[id] ?? {} }
    }
    const listing = {
      pilots: pilots.map(row),
      mechs: mechs.map(row),
      softLinks: Object.entries(flies).map(([pilotId, mechId]) => ({
        type: 'mech-to-pilot',
        from: { id: mechId },
        to: { id: pilotId }
      }))
    } as unknown as CrewSources['listing']
    return crewPortraits({ listing, pilots, mechs }, ...rest)
  }

  test('each pilot by name, with the Mech they fly, their picture and their sheet', () => {
    const photo = { kind: 'url', url: 'https://example.com/rook.png' }
    const listed = crew({
      bodies: { 'a-p1': { photo, classRef: 'hauler' } },
      flies: { 'a-p1': 'a-m1' },
      pilots: [pilot({}), pilot({ _id: 'p2', linkId: 'a-p2', name: 'Vesper' })],
      mechs: [mech({}), mech({ _id: 'm2', linkId: 'a-m2', name: 'Thresher' })]
    })
    expect(listed.map(p => [p.name, p.mech, p.href, p.classRef])).toEqual([
      ['Rook', 'Spectrum', '/pilots/a-p1', 'hauler'],
      ['Vesper', undefined, '/pilots/a-p2', undefined]
    ])
    // The Mech's SP says it is Down too.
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

  // r8 C5 (LG8-09): a pregen's spare, taken by another player, shows once, under them.
  test('a Mech taken from a pregen is listed under its new Pilot only', () => {
    const listed = crew({
      flies: { 'a-p2': 'a-m1' },
      pilots: [
        pilot({ _id: 'hotdog', linkId: 'a-hotdog', ownerId: null, name: 'Hotdog' }),
        pilot({
          _id: 'p2',
          linkId: 'a-p2',
          ownerId: 'u2',
          name: 'Magpie'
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
    expect(gameChips({ pending: 0, played: null })).toEqual([])
  })
})

describe('its channel chip', () => {
  test('a bound channel lists last, by its name', () => {
    expect(gameChips({ channel: '#salvage-run' })).toEqual([
      { key: 'channel', label: '#salvage-run' }
    ])
  })
})
