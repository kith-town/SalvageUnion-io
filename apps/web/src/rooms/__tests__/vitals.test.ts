import { describe, expect, test } from 'bun:test'
import { mechMaxima, pilotMaxima } from 'game-domain/rules/crewStatus'
import { MechSchema } from 'game-domain/schemas/mech'
import { PilotSchema } from 'game-domain/schemas/pilot'
import { migrateRoom as migrate } from 'kithtown/kith/worker/rooms'
import { resolveChassisRef } from 'salvageunion-reference/rules'
import { seedShelf } from '../account/__tests__/seedShelf'
import { AccountRoomLogic } from '../account/accountRoomLogic'
import { AT, bodies, MEDIATOR, PLAYER, stubApplyOp, table } from '../game/__tests__/harness'
import { ACCOUNT_ROOM } from '../schemas'
import { crewVitals, loadCrewReference, unitVitals } from '../vitals'
import { bunSql } from './bunSql'

/**
 * A Shelf holding pilot p1, mech m1 which they fly, and crawler c1, with a seat
 * from before Play went away: `aboard` ejected, and boarded in m1. p2 has Beefcake.
 */
function shelf(aboard = 'p1') {
  const sql = bunSql()
  migrate(sql, ACCOUNT_ROOM)
  const room = new AccountRoomLogic(sql, { applyOp: stubApplyOp, newId: () => 'id' })
  const unit = (kind: 'pilot' | 'mech' | 'crawler', id: string) => ({
    kind,
    id,
    body: {
      ...bodies[kind](id),
      ...(id === 'p2' ? { abilities: ['beefcake'] } : {})
    } as Record<string, unknown>
  })
  seedShelf(
    room,
    {
      owner: PLAYER,
      units: [unit('pilot', 'p1'), unit('pilot', 'p2'), unit('mech', 'm1'), unit('crawler', 'c1')],
      links: [
        {
          type: 'mech-to-pilot',
          from: { type: 'mech', id: 'm1' },
          to: { type: 'pilot', id: 'p1' }
        }
      ],
      seats: [
        { pilotId: aboard, mount: { kind: 'boarded', mechId: 'm1' }, range: 'Far', ejected: true }
      ]
    },
    AT
  )
  return room.shelf.store
}

describe('unitVitals', () => {
  test('derives a pilot’s maxima; an old seat’s ejection is not read', async () => {
    const { maxHP, maxAP } = pilotMaxima(PilotSchema.parse(bodies.pilot('p1')), null)
    expect(await unitVitals(shelf(), 'p1')).toMatchObject({
      kind: 'pilot',
      maxHP,
      maxAP,
      status: { ejected: false },
      attention: false
    })
  })

  test('derives a mech’s maxima from the pilot flying it', async () => {
    const mech = MechSchema.parse(bodies.mech('m1'))
    const pilot = PilotSchema.parse(bodies.pilot('p1'))
    const { maxSP, maxEP, maxHeat } = mechMaxima(mech, pilot.abilities, [])
    expect(await unitVitals(shelf(), 'm1')).toMatchObject({ kind: 'mech', maxSP, maxEP, maxHeat })
  })

  test('a mech’s maxima are its assigned pilot’s, whoever an old seat left aboard', async () => {
    const store = shelf('p2')
    const pilot = PilotSchema.parse(bodies.pilot('p1'))
    const { maxSP, maxEP, maxHeat } = mechMaxima(
      MechSchema.parse(bodies.mech('m1')),
      pilot.abilities,
      []
    )
    expect(await unitVitals(store, 'm1')).toMatchObject({ maxSP, maxEP, maxHeat })
  })

  test('answers null for a crawler and for a unit the room does not hold', async () => {
    const store = shelf()
    expect(await unitVitals(store, 'c1')).toBeNull()
    expect(await unitVitals(store, 'nope')).toBeNull()
  })
})

describe('crewVitals', () => {
  test('a mech carries its chassis’s Tech Level', async () => {
    await loadCrewReference()
    const { room } = table()
    const mech = (id: string, chassisRef: string) =>
      room.units.create(MEDIATOR, {
        id,
        kind: 'mech',
        body: { ...bodies.mech(id), chassisRef },
        at: AT
      })
    mech('m1', 'mule')
    // A chassis the reference does not hold has none to show.
    mech('m2', 'nope')
    const tl = (resolveChassisRef('mule') as { techLevel?: number } | null)?.techLevel
    expect(tl).toBeNumber()
    expect(crewVitals(room.store).mechs.map(m => m.techLevel)).toEqual([tl as number, null])
  })
})
