/** A mech's reactor writes (`reactorWrites.model`): a Push, whose harm it does, and a Meltdown. */
import { describe, expect, mock, test } from 'bun:test'
import { mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { confirmMeltdown, pushMech } from '../reactorWrites.model'
import { stubStore } from './stubStore'

/** Dice that land as given, in order. */
const dice = (...faces: number[]) => {
  const left = [...faces]
  return () => left.shift() ?? 20
}

describe('a Push', () => {
  const pilot = pilotFixture({ id: 'p-push', currentHP: 6 })
  // A Bio-Chassis: a failed Heat Check that lands on 12 burns its pilot.
  const mech = mechFixture({ id: 'm-push', chassisRef: 'fleshripper', currentHeat: 0 })
  const push = (over: { pilotIsTheirs?: boolean } = {}) => {
    const { store, calls } = stubStore(mech, pilot)
    const onApplied = mock(() => {})
    const pushed = pushMech(
      { store, mech, pilot, crawler: null, roll: dice(2, 12), heatScale: 1, ...over },
      onApplied
    )
    return { calls, onApplied, pushed }
  }

  test('writes the mech, then its pilot’s harm', async () => {
    const { calls, onApplied, pushed } = push()
    expect(pushed?.effect.pilotDamage).toBeGreaterThan(0)
    await Bun.sleep(0)
    expect(onApplied).toHaveBeenCalledTimes(1)
    expect(calls.map(c => c.id)).toEqual(['m-push', 'p-push'])
    expect(calls[1]?.patch).toEqual({ currentHP: 6 - (pushed?.effect.pilotDamage ?? 0) })
  })

  test('leaves a pilot who is somebody else’s alone', async () => {
    const { calls } = push({ pilotIsTheirs: false })
    await Bun.sleep(0)
    expect(calls.map(c => c.id)).toEqual(['m-push'])
  })

  test('past the Heat Cap writes nothing', () => {
    const hot = { ...mech, currentHeat: 99 }
    const { store, calls } = stubStore(hot)
    const args = { store, mech: hot, pilot: null, crawler: null, roll: dice(20), heatScale: 1 }
    expect(pushMech(args, () => {})).toBeNull()
    expect(calls).toEqual([])
  })
})

test('a confirmed Meltdown marks the mech Destroyed beside what it had', async () => {
  const { store, calls } = stubStore(mechFixture({ id: 'm-melt', conditions: ['Vulnerable'] }))
  const onApplied = mock(() => {})
  confirmMeltdown(store, 'm-melt', onApplied)
  await Bun.sleep(0)
  expect(onApplied).toHaveBeenCalledTimes(1)
  expect(calls[0]?.patch.conditions).toEqual(expect.arrayContaining(['Vulnerable', 'Destroyed']))
})
