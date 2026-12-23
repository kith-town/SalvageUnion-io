/**
 * deckActivation: an activation that spends nothing writes nothing and goes
 * straight on (`onPaid` at once), whether the action is the pilot's or a
 * companion's on its pilot host.
 */
import { afterEach, describe, expect, mock, test } from 'bun:test'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { mechFixture } from '../../components/__tests__/fixtures'
import { toast } from '../../components/containers/toast'
import type { PlayAction } from '../../lib/rules/actionList'
import { loadoutTurn, writeInTurn } from '../../lib/writeInTurn'
import {
  actionUsesLeft,
  activationShort,
  chargedCurrency,
  companionNow,
  healsHp,
  payActivation
} from '../deckActivation.model'
import { clearPlayRolls, onPlayRoll } from '../playRolls.model'
import { headTo, vitalSettled } from '../vitalWrites.model'
import { stubStore } from './stubStore'

const FREE = { epCost: 0, heat: 0, maxUses: 0 }

const pilot = {
  id: 'p1',
  name: 'Bonesaw',
  partners: [
    { id: 'pt-rex', hostRef: 'combat-drone', hostSchema: 'drones', systems: [], modules: [] }
  ]
} as unknown as Pilot

const action = (over: Partial<PlayAction> = {}): PlayAction =>
  ({ key: 'k', name: 'Hold Fast', slug: 'hold-fast', ...over }) as PlayAction

describe('an activation that spends nothing', () => {
  test("the pilot's: no AP write, and on at once", () => {
    const { store, calls } = stubStore(pilot)
    const onPaid = mock(() => {})
    payActivation({ store, pilot, mech: null, crawler: null }, action(), 'AP', FREE, onPaid)
    expect(onPaid).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
  })

  test("a companion's on its pilot: no write to the host, and on at once", () => {
    const { store, calls } = stubStore(pilot)
    const onPaid = mock(() => {})
    const companion = { id: 'pt-rex', name: 'Rex', host: { kind: 'pilot', id: 'p1' } } as const
    payActivation(
      { store, pilot, mech: null, crawler: null },
      action({ companion: companion as PlayAction['companion'] }),
      'EP',
      FREE,
      onPaid
    )
    expect(onPaid).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
  })

  test('a companion over its Heat Cap once its step is counted pays nothing', () => {
    const { store, calls } = stubStore(pilot)
    const onPaid = mock(() => {})
    const onRefused = mock(() => {})
    const companion = {
      id: 'pt-rex',
      name: 'Rex',
      tone: 'pilot',
      host: { kind: 'pilot', id: 'p1' }
    } as const
    const units = { store, pilot, mech: null, crawler: null }
    const cap = companionNow(units, companion)?.heatCap ?? 0
    // The + pressed just before, its write still on the way.
    headTo('pt-rex:currentHeat', cap)
    payActivation(
      units,
      action({ companion: companion as PlayAction['companion'] }),
      'EP',
      { ...FREE, heat: 1 },
      onPaid,
      onRefused
    )
    vitalSettled('pt-rex:currentHeat')
    expect(onPaid).not.toHaveBeenCalled()
    expect(onRefused).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
  })

  test('a companion its host no longer holds pays nothing and stays put', () => {
    const { store, calls } = stubStore({ ...pilot, partners: [] } as Pilot)
    const onPaid = mock(() => {})
    const companion = { id: 'pt-gone', name: 'Gone', host: { kind: 'pilot', id: 'p1' } } as const
    payActivation(
      { store, pilot, mech: null, crawler: null },
      action({ companion: companion as PlayAction['companion'] }),
      'EP',
      FREE,
      onPaid
    )
    expect(onPaid).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })
})

describe('a spend says itself with Undo', () => {
  afterEach(() => toast.dismiss())

  const undoOf = (id: string) => {
    const line = toast.getToasts().find(t => t.id === id)
    const action = line && 'action' in line ? line.action : undefined
    return action && typeof action === 'object' && 'onClick' in action ? action.onClick : undefined
  }

  test("the pilot's AP: Undo writes back the AP it started from", async () => {
    // Its own id: the run's starting value is kept by number key across tests.
    const spender = { ...pilot, id: 'p-undo', currentAP: 3 } as Pilot
    const { store, calls } = stubStore(spender)
    payActivation(
      { store, pilot: spender, mech: null, crawler: null },
      action(),
      'AP',
      { ...FREE, epCost: 1 },
      () => {}
    )
    expect(calls).toEqual([{ type: 'pilot', id: 'p-undo', patch: { currentAP: 2 } }])
    const undo = undoOf('pilot:p-undo:currentAP')
    expect(undo).toBeDefined()
    undo?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)).toEqual({ type: 'pilot', id: 'p-undo', patch: { currentAP: 3 } })
  })
})

describe("a mech's activation: Undo writes back everything it spent", () => {
  afterEach(() => toast.dismiss())

  const undoOf = (id: string) => {
    const line = toast.getToasts().find(t => t.id === id)
    const action = line && 'action' in line ? line.action : undefined
    return action && typeof action === 'object' && 'onClick' in action ? action.onClick : undefined
  }

  const mechWith = (id: string, over: Partial<Mech> = {}) =>
    mechFixture({ id, chassisRef: 'mule', currentEP: 6, currentHeat: 1, ...over })

  test('EP, Heat and a Use: one line, and Undo restores all three', async () => {
    const mech = mechWith('m-all', { itemUses: { 'hold-fast': 2, other: 1 } })
    const { store, calls } = stubStore(mech)
    payActivation(
      { store, pilot, mech, crawler: null },
      action(),
      'EP',
      { epCost: 2, heat: 1, maxUses: 3 },
      () => {}
    )
    expect(calls).toEqual([
      {
        type: 'mech',
        id: 'm-all',
        patch: { currentEP: 4, currentHeat: 2, itemUses: { 'hold-fast': 1, other: 1 } }
      }
    ])
    undoOf('mech:m-all:activation')?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)).toEqual({
      type: 'mech',
      id: 'm-all',
      patch: { currentEP: 6, currentHeat: 1, itemUses: { 'hold-fast': 2, other: 1 } }
    })
  })

  test('a copy taken off while the press waited: its Uses stay under their new keys', async () => {
    const mech = mechWith('m-turn', { systems: ['a', 'a'], itemUses: { a: 0, 'a#2': 2 } })
    const { store, calls } = stubStore(mech)
    let now = mech
    const held = { ...store, get: () => now } as unknown as typeof store
    let land = () => {}
    void writeInTurn(loadoutTurn('m-turn'), () => new Promise<void>(done => (land = done)))
    payActivation(
      { store: held, pilot, mech, crawler: null },
      { ...action(), slug: 'a', itemKey: 'a#2' },
      'EP',
      { epCost: 2, heat: 0, maxUses: 3 },
      () => {}
    )
    expect(calls).toEqual([])
    now = { ...mech, systems: ['a'], itemUses: { a: 2 } }
    land()
    await Bun.sleep(0)
    expect(calls).toEqual([{ type: 'mech', id: 'm-turn', patch: { currentEP: 4 } }])
  })

  test('one that waited for another is undone from what it was paid off, not from its press', async () => {
    const mech = mechWith('m-two', { currentEP: 10 })
    const { store, calls } = stubStore(mech)
    let now = mech
    const held = { ...store, get: () => now } as unknown as typeof store
    let land = () => {}
    void writeInTurn(loadoutTurn('m-two'), () => new Promise<void>(done => (land = done)))
    const units = { store: held, pilot, mech, crawler: null }
    payActivation(units, action(), 'EP', { epCost: 3, heat: 0, maxUses: 0 }, () => {})
    // The one before it lands: 2 EP.
    now = { ...mech, currentEP: 8 }
    land()
    await Bun.sleep(0)
    expect(calls.at(-1)?.patch).toEqual({ currentEP: 5 })
    undoOf('mech:m-two:activation')?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)?.patch).toEqual({ currentEP: 8 })
  })

  test('an action that costs only Heat says itself, and Undo takes the Heat off', async () => {
    const mech = mechWith('m-heat')
    const { store, calls } = stubStore(mech)
    payActivation(
      { store, pilot, mech, crawler: null },
      action(),
      'EP',
      { epCost: 0, heat: 2, maxUses: 0 },
      () => {}
    )
    expect(calls).toEqual([{ type: 'mech', id: 'm-heat', patch: { currentHeat: 3 } }])
    const undo = undoOf('mech:m-heat:activation')
    expect(undo).toBeDefined()
    undo?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)).toEqual({ type: 'mech', id: 'm-heat', patch: { currentHeat: 1 } })
  })

  test('an action that costs only a Use says itself, and Undo gives the Use back', async () => {
    const mech = mechWith('m-uses')
    const { store, calls } = stubStore(mech)
    payActivation(
      { store, pilot, mech, crawler: null },
      action(),
      'EP',
      { epCost: 0, heat: 0, maxUses: 2 },
      () => {}
    )
    expect(calls).toEqual([{ type: 'mech', id: 'm-uses', patch: { itemUses: { 'hold-fast': 1 } } }])
    const undo = undoOf('mech:m-uses:activation')
    expect(undo).toBeDefined()
    undo?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)).toEqual({
      type: 'mech',
      id: 'm-uses',
      patch: { itemUses: { 'hold-fast': 2 } }
    })
  })
})

// r3 L1 (SB3-05): a First Aid Kit pressed in Play spent no Use, said nothing and logged nothing.
describe("a pilot's gear with Uses is counted", () => {
  afterEach(() => {
    toast.dismiss()
    clearPlayRolls()
  })

  const undoOf = (id: string) => {
    const line = toast.getToasts().find(t => t.id === id)
    const action = line && 'action' in line ? line.action : undefined
    return action && typeof action === 'object' && 'onClick' in action ? action.onClick : undefined
  }

  const kit = action({
    name: 'First Aid Kit',
    slug: 'first-aid-kit',
    kind: 'equipment',
    ownerName: 'First Aid Kit'
  })
  const USES = { epCost: 0, heat: 0, maxUses: 3 }

  test('using it spends one Use on the sheet’s own count, says so with Undo, and writes a Feed line', async () => {
    const medic = { ...pilot, id: 'p-kit', currentHP: 7, equipment: ['first-aid-kit'] } as Pilot
    const { store, calls, metas } = stubStore(medic)
    const onPaid = mock(() => {})
    const fed: string[] = []
    const unhear = onPlayRoll(roll => fed.push(roll.label ?? ''))
    payActivation({ store, pilot: medic, mech: null, crawler: null }, kit, 'AP', USES, onPaid)
    // The sheet's key and shape (`equipmentUses`: uses remaining), and nothing else:
    // healing stays the player's own HP change.
    expect(calls).toEqual([
      { type: 'pilot', id: 'p-kit', patch: { equipmentUses: { 'first-aid-kit': 2 } } }
    ])
    await Bun.sleep(0)
    expect(onPaid).toHaveBeenCalledTimes(1)
    expect(fed).toEqual(['Used First Aid Kit · Uses 3→2'])
    undoOf('pilot:p-kit:activation')?.({} as never)
    await Bun.sleep(0)
    expect(calls.at(-1)).toEqual({
      type: 'pilot',
      id: 'p-kit',
      patch: { equipmentUses: { 'first-aid-kit': 3 } }
    })
    expect(metas.at(-1)?.source).toBe('play-undo')
    expect(fed.at(-1)).toBe('Undo · First Aid Kit · Uses 2→3')
    unhear()
  })

  test('it counts down from what is left, keeps the other items’ counts, and stops at none', () => {
    const medic = {
      ...pilot,
      id: 'p-kit2',
      equipment: ['first-aid-kit'],
      equipmentUses: { 'first-aid-kit': 1, flare: 2 }
    } as unknown as Pilot
    const { store, calls } = stubStore(medic)
    payActivation({ store, pilot: medic, mech: null, crawler: null }, kit, 'AP', USES, () => {})
    expect(calls).toEqual([
      { type: 'pilot', id: 'p-kit2', patch: { equipmentUses: { 'first-aid-kit': 0, flare: 2 } } }
    ])
    const spent = { ...medic, id: 'p-kit3', equipmentUses: { 'first-aid-kit': 0 } } as Pilot
    const none = stubStore(spent)
    const onPaid = mock(() => {})
    payActivation(
      { store: none.store, pilot: spent, mech: null, crawler: null },
      kit,
      'AP',
      USES,
      onPaid
    )
    expect(none.calls).toEqual([])
    expect(onPaid).toHaveBeenCalledTimes(1)
  })

  test('an ability with a Uses trait is not gear: its count is not the inventory’s', () => {
    const { store, calls } = stubStore(pilot)
    payActivation(
      { store, pilot, mech: null, crawler: null },
      action({ kind: 'ability' }),
      'AP',
      USES,
      () => {}
    )
    expect(calls).toEqual([])
  })
})

// r4 A2 (LG4-16): the action's Uses chip read its maximum after a Use was spent.
describe('the Uses an action has left', () => {
  const USES = { epCost: 0, heat: 0, maxUses: 5 }

  test("a mech's: what its sheet's count says, full when never stored", () => {
    const mortar = action({ slug: 'mini-mortar', currency: 'EP', economy: USES })
    const mech = { id: 'm-left', itemUses: { 'mini-mortar': 4 } } as unknown as Mech
    const { store } = stubStore(mech)
    expect(actionUsesLeft({ store, pilot, mech, crawler: null }, mortar)).toEqual({
      left: 4,
      max: 5
    })
    const unspent = { id: 'm-full' } as unknown as Mech
    expect(
      actionUsesLeft(
        { store: stubStore(unspent).store, pilot, mech: unspent, crawler: null },
        mortar
      )
    ).toEqual({ left: 5, max: 5 })
  })

  test("a pilot's carried gear: its inventory's count; an action that counts none has none", () => {
    const kit = action({
      slug: 'first-aid-kit',
      kind: 'equipment',
      currency: 'AP',
      economy: { epCost: 0, heat: 0, maxUses: 3 }
    })
    const medic = { ...pilot, id: 'p-left', equipmentUses: { 'first-aid-kit': 1 } } as Pilot
    const { store } = stubStore(medic)
    const units = { store, pilot: medic, mech: null, crawler: null }
    expect(actionUsesLeft(units, kit)).toEqual({ left: 1, max: 3 })
    expect(actionUsesLeft(units, action({ currency: 'AP', economy: FREE }))).toBeNull()
  })
})

describe('an activation that cannot be paid for', () => {
  const units = (over: Partial<Pilot>) => {
    const p = { ...pilot, ...over } as Pilot
    return { store: stubStore(p).store, pilot: p, mech: null, crawler: null }
  }

  test('says what it needs and what there is; at the cost exactly it can', () => {
    const economy = { epCost: 2, heat: 0, maxUses: 0 }
    const costed = action({ economy, currency: 'AP' })
    expect(activationShort(units({ currentAP: 1 }), costed)).toBe('Needs 2 AP, you have 1')
    expect(activationShort(units({ currentAP: 2 }), costed)).toBeNull()
  })

  test('an item with no Uses left says so', () => {
    const kit = action({
      kind: 'equipment',
      slug: 'first-aid-kit',
      currency: 'AP',
      economy: { epCost: 0, heat: 0, maxUses: 3 }
    })
    expect(activationShort(units({ equipmentUses: { 'first-aid-kit': 0 } }), kit)).toBe(
      'No Uses left'
    )
    expect(activationShort(units({ equipmentUses: { 'first-aid-kit': 1 } }), kit)).toBeNull()
  })
})

test('Area Salvage is charged to the Mech aboard, everything else as it says', () => {
  const salvage = action({ currency: 'AP', action: { tableName: 'Area Salvage' } as never })
  const other = action({ currency: 'AP', action: {} as never })
  expect(chargedCurrency(salvage, true)).toBe('EP')
  expect(chargedCurrency(salvage, false)).toBe('AP')
  expect(chargedCurrency(other, true)).toBe('AP')
})

test('what an action heals is read off its own text', () => {
  const says = (value: string) =>
    healsHp(action({ action: { content: [{ type: 'paragraph', value }] } as never }))
  expect(says('A target creature of your choice in Range regains 3 Hit Points.')).toBe(3)
  expect(says('It heals a creature within Range up to 10 HP. Then more.')).toBe(10)
  expect(says('Deals 3 HP damage.')).toBeNull()
})

describe('another surface spends by the same rules, in its own name', () => {
  afterEach(() => {
    toast.dismiss()
    clearPlayRolls()
  })

  test("the pilot's AP: its tag on the write, no toast and nothing in Play's Feed", async () => {
    const spender = { ...pilot, id: 'p-sheet', currentAP: 3 } as Pilot
    const { store, calls, metas } = stubStore(spender)
    const said = mock(() => {})
    const stop = onPlayRoll(said)
    const as = (did: string) => ({ kind: 'manual', source: `live-sheet:${did}` }) as const
    const paid = mock(() => {})
    payActivation(
      { store, pilot: spender, mech: null, crawler: null, as },
      action(),
      'AP',
      { epCost: 2, heat: 0, maxUses: 0 },
      paid
    )
    await Promise.resolve()
    await Promise.resolve()
    stop()
    expect(paid).toHaveBeenCalledTimes(1)
    expect(calls.map(call => call.patch)).toEqual([{ currentAP: 1 }])
    expect(metas).toEqual([as('Hold Fast')])
    expect(toast.getToasts()).toEqual([])
    expect(said).not.toHaveBeenCalled()
  })
})
