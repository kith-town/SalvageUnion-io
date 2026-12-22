/**
 * Bringing back what a removal took (`bringBack`, r6 C7): the Worker moves
 * the owed units from the player's Training Bay into the Game, together
 * where it can, else each on its own, and tells the room which came back.
 */
import { describe, expect, test } from 'bun:test'
import { LEAVING } from '../../../rooms/game/units'
import type { UnitHome, UnitParcel } from '../../../rooms/handoff'
import { RoomRefusal } from '../../../rooms/refusal'
import type { GameRoomStub } from '../../roomStubs'
import { bringBack } from '../rejoin'

type Owed = { moved: string[]; kept: string[] }

/** A Training Bay and a Game room, the room refusing the units in `refuse`. */
function homes(owed: Owed, refuse: string[] = []) {
  const acts: [string, unknown][] = []
  const accepted: string[] = []
  const parcels = new Map<string, string>()
  const account = {
    offer: ({ leaseId, unitId }: { leaseId: string; unitId: string }) => {
      parcels.set(leaseId, unitId)
      return { leaseId, unit: { id: unitId } } as unknown as UnitParcel
    },
    release: () => undefined,
    cancel: () => undefined
  } as unknown as UnitHome
  const room = {
    act: (_actor: string, name: string, args: unknown) => {
      acts.push([name, args])
      return name === 'returning' ? { ok: true, value: owed } : { ok: true, value: undefined }
    },
    accept: (parcel: UnitParcel) => {
      if (refuse.includes(parcel.unit.id)) throw new Error('refused')
      accepted.push(parcel.unit.id)
    },
    refuseLease: () => 'refused'
  } as unknown as GameRoomStub
  let n = 0
  const run = () => bringBack(room, account, 'g1', 'u1', () => `lease-${++n}`)
  return { run, acts, accepted, room }
}

describe('bringBack', () => {
  test('nothing owed: the room is asked once and told nothing', async () => {
    const { run, acts } = homes({ moved: [], kept: [] })
    await run()
    expect(acts).toEqual([['returning', undefined]])
  })

  test('the owed units come back together, and the room hears which', async () => {
    const { run, acts, accepted } = homes({ moved: ['p1', 'm1'], kept: [] })
    await run()
    expect(accepted).toEqual(['p1', 'm1'])
    expect(acts.at(-1)).toEqual(['returned', { moved: ['p1', 'm1'] }])
  })

  test('when they cannot come together, each comes on its own; a refused one stays', async () => {
    const { run, acts, accepted } = homes({ moved: ['p1', 'm1'], kept: [] }, ['m1'])
    await run()
    expect(accepted).toContain('p1')
    expect(acts.at(-1)).toEqual(['returned', { moved: ['p1'] }])
  })

  test('one deleted meanwhile does not keep the others on their way, a hidden Campaign shown again too', async () => {
    const { acts, accepted, room } = homes({ moved: ['p1', 'm1'], kept: [] })
    const leased = new Map<string, string>()
    const account = {
      offer: ({ leaseId, unitId }: { leaseId: string; unitId: string }) => {
        if (unitId === 'm1') throw new RoomRefusal('That is not in your Training Bay')
        if ([...leased.values()].includes(unitId)) throw new RoomRefusal(LEAVING)
        leased.set(leaseId, unitId)
        return { leaseId, unit: { id: unitId } } as unknown as UnitParcel
      },
      release: () => undefined,
      cancel: (leaseId: string) => void leased.delete(leaseId)
    } as unknown as UnitHome
    let n = 0
    await bringBack(room, account, 'g1', 'u1', () => `lease-${++n}`, { quiet: true })
    expect(accepted).toEqual(['p1'])
    expect(acts.at(-1)).toEqual(['returned', { moved: ['p1'], quiet: true }])
  })
})
