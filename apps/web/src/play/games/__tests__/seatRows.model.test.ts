import { describe, expect, test } from 'bun:test'
import type { GameListing } from '../../../replica/gameListing'
import { pilotMechIds, seatRows } from '../seatRows.model'

const unit = (id: string, ownerId: string | null, body: Record<string, unknown>) => ({
  _id: id,
  appId: id,
  ownerId,
  body: { id, ...body }
})

/** Hotdog, a pregen, came with Mazona; Priya took Mazona. */
const LISTING = {
  pilots: [
    unit('hotdog', null, { callsign: 'Hotdog' }),
    unit('magpie', 'priya', { callsign: 'Magpie' })
  ],
  mechs: [unit('mazona', 'priya', { name: 'Mazona' })],
  crawlers: [],
  npcs: [],
  softLinks: [
    {
      id: 'l1',
      type: 'mech-to-pilot',
      from: { kind: 'mech', id: 'mazona' },
      to: { kind: 'pilot', id: 'hotdog' }
    }
  ],
  primaryCrawlerId: null
} as unknown as GameListing

const MEMBERS = [
  { userId: 'priya', displayName: 'Priya', mediator: false, joinedAt: 1 }
] as unknown as Parameters<typeof seatRows>[1]

// r8 C5 (LG8-09): one Mech, one line.
describe('a pregen’s spare Mech taken by another player', () => {
  test('leaves its old Pilot’s seat, whose link still names it', () => {
    const { rows } = seatRows(LISTING, MEMBERS, null)
    const of = (who: string) => rows.find(r => r.pilot?.name.startsWith(who))?.pilot?.mech
    expect(of('Hotdog')).toBeNull()
    expect(of('Magpie')).toBeNull()
  })

  test('is its new Pilot’s once assigned to them', () => {
    const assigned = {
      ...LISTING,
      softLinks: [{ ...LISTING.softLinks[0], to: { kind: 'pilot', id: 'magpie' } }]
    } as unknown as GameListing
    expect(pilotMechIds(assigned)).toEqual(
      new Map([
        ['hotdog', null],
        ['magpie', 'mazona']
      ])
    )
  })
})
