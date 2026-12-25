/**
 * A sheet's Roll: its three steps on a mech. A press on a shortcut spends
 * nothing until Roll; Roll pays in this sheet's name, then says the die; a
 * Push adds its Heat; what cannot be paid cannot be rolled; and a sheet only
 * read, or inside Play, has none of it.
 */

import { beforeAll, describe, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { ReactNode } from 'react'
import { crawlerFixture, mechFixture, pilotFixture } from '../../../components/__tests__/fixtures'
import { hydrateStores } from '../../../components/__tests__/hydrateStores'
import type { rollForTable } from '../../../components/index'
import { stubStore } from '../../../play/__tests__/stubStore'
import { noteMade, stoodBack, unmadeUnless } from '../../../replica/madeHere'
import { RowRules } from '../../dash/RowRules'
import type { RollMade } from '../postRoll.model'
import { postRoll } from '../postRoll.model'
import { useDueRolls, useRollShortcut } from '../rollContext.model'
import { SheetRoll } from '../SheetRoll'
import type { RollUnit } from '../sheetRoll.model'
import {
  asks,
  atTwentyTable,
  crewedBy,
  leastOf,
  mostCost,
  rollChoices,
  rollCost,
  rollEconomy,
  rolled,
  rollsLeft,
  tablesReached,
  techLevelOf
} from '../sheetRoll.model'

beforeAll(hydrateStores)

const MORTAR = 'mini-mortar'

/** The row of the mech's one weapon, as the sheet draws it. */
function Weapon() {
  return <div>{useRollShortcut()({ slug: MORTAR })}</div>
}

/** The rolls the mech's vitals call for at their ends, as its rows offer them. */
function Due() {
  return Object.values(useDueRolls()).map(({ label, onPress }) => (
    <button type="button" key={label} onClick={onPress}>
      {label}
    </button>
  ))
}

/** How many ops the tests have made. */
let made = 0

const dice =
  (die: number): typeof rollForTable =>
  async () =>
  () =>
    die

function sheet(
  over: Partial<Mech> = {},
  unit?: RollUnit | null,
  { live = true, canWrite = true, children = (<Weapon />) as ReactNode, die = 12 } = {}
) {
  const mech = mechFixture({
    id: 'mech-roll-1',
    chassisRef: 'mazona',
    systems: [MORTAR, 'escape-hatch'],
    modules: ['survey-scanner'],
    currentEP: 5,
    currentHeat: 0,
    ...over
  })
  const { store, calls, metas } = stubStore(mech)
  const post = mock(async (_: RollUnit, __: RollMade) => {})
  // As the real store does, each write is an op this tab made; Undo takes back the newest.
  const ops: string[] = []
  const update = store.update
  const logged = {
    ...store,
    update: (async (type, id, patch, meta) => {
      const op = `op-${++made}`
      ops.push(op)
      noteMade({ id: op, unitId: id, source: meta.source })
      return update(type, id, patch, meta)
    }) as typeof update
  }
  const undoLast = mock(async () => {
    const op = ops.pop()
    if (op) stoodBack([op], true)
    return op !== undefined
  })
  render(
    <SheetRoll
      unit={
        unit === undefined
          ? { kind: 'mech', mech, pilot: null, pilotIsTheirs: false, crawler: null }
          : unit
      }
      canWrite={canWrite}
      store={logged as never}
      undo={live ? { standing: false, next: undefined, undoLast } : null}
      rollFor={dice(die)}
      post={post}
    >
      {children}
    </SheetRoll>
  )
  return { store: logged, calls, metas, undoLast, post }
}

const mechUnit = (mech: Mech): RollUnit => ({
  kind: 'mech',
  mech,
  pilot: null,
  pilotIsTheirs: false,
  crawler: null
})

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const panel = () => screen.getByRole('dialog')

/** What the roll came to, once it shows. */
async function cameTo(): Promise<string> {
  await waitFor(() => expect(panel().querySelector('.su-steps__result')).toBeTruthy())
  return panel().querySelector('.su-steps__result')?.textContent ?? ''
}

describe('postRoll', () => {
  const mortar: RollMade = { table: 'Core Mechanic', roll: 17, label: 'Mini Mortar' }
  const withFetch = async (answer: () => Promise<Response>, run: () => Promise<void>) => {
    const real = globalThis.fetch
    const sent: unknown[] = []
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)))
      return answer()
    }) as never
    try {
      await run()
    } finally {
      globalThis.fetch = real
    }
    return sent
  }
  const unbound = async () => Response.json({ ok: true, value: { kind: 'unbound' } })

  test('sends a roll of a unit in a Campaign, as its pilot, and nothing for one in none', async () => {
    const pilot = pilotFixture({ id: 'p1' })
    const inGame = { ...mechUnit(mechFixture({ id: 'm1', gameId: 'g1' })), pilot } as RollUnit
    const sent = await withFetch(unbound, async () => {
      await postRoll(mechUnit(mechFixture({ id: 'm1' })), mortar)
      await postRoll(inGame, mortar)
    })
    expect(sent).toEqual([
      {
        name: 'channelBindings.postRoll',
        args: {
          gameId: 'g1',
          pilotId: 'p1',
          roll: { tableName: 'Core Mechanic', rolls: [17], label: 'Mini Mortar' }
        }
      }
    ])
  })

  test('one that fails holds up none after it', async () => {
    const inGame = mechUnit(mechFixture({ id: 'm1', gameId: 'g1' }))
    let down = true
    const answer = async () => {
      if (!down) return unbound()
      down = false
      throw new TypeError('Failed to fetch')
    }
    const sent = await withFetch(answer, async () => {
      await Promise.all([postRoll(inGame, mortar), postRoll(inGame, { table: 'Rumour', roll: 2 })])
    })
    expect(sent).toHaveLength(2)
  })
})

describe('SheetRoll', () => {
  test('Attack opens the check and spends nothing; Roll spends the use, then says the die', async () => {
    const { calls, metas, undoLast, post } = sheet()
    press('Attack with Mini Mortar')
    expect(panel().textContent).toContain('Spends 1 use, leaves 4')
    expect(post).not.toHaveBeenCalled()
    expect(calls).toEqual([])
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    expect(await cameTo()).toContain('12')
    expect(calls).toEqual([
      { type: 'mech', id: 'mech-roll-1', patch: { itemUses: { [MORTAR]: 4 } } }
    ])
    expect(metas).toEqual([{ kind: 'manual', source: 'live-sheet:Mini Mortar' }])
    expect(panel().textContent).toContain('1 use spent, 4 left.')
    expect(post.mock.calls.map(([, sent]) => sent)).toEqual([
      { table: 'Core Mechanic', roll: 12, label: 'Mini Mortar' }
    ])
    // One that fails leaves the result; one that lands, wherever it was pressed, takes it.
    undoLast.mockResolvedValueOnce(false)
    press('Undo')
    expect(panel().textContent).toContain('1 use spent')
    await act(async () => void (await undoLast()))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('two presses of Roll spend once', async () => {
    const { calls } = sheet()
    press('Attack with Mini Mortar')
    const roll = within(panel()).getByRole('button', { name: 'Roll' })
    fireEvent.click(roll)
    fireEvent.click(roll)
    await screen.findByRole('status')
    expect(calls).toHaveLength(1)
  })

  test('Push rolls again for its Heat, once', async () => {
    const { calls, metas, undoLast } = sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    // A press while the roll settles is dropped, so let it.
    const push = await screen.findByRole('button', { name: /^Push/ })
    await Promise.resolve()
    fireEvent.click(push)
    expect(await screen.findByRole('button', { name: 'Undo the Push' })).toBeDefined()
    expect(panel().contains(document.activeElement)).toBe(true)
    expect(screen.queryAllByRole('button', { name: /^Push/ })).toHaveLength(0)
    expect(calls.at(-1)?.patch).toMatchObject({ currentHeat: 2 })
    expect(metas.at(-1)?.source).toBe('live-sheet:Mini Mortar')
    // Once it is undone, and not before, the roll it was made on stands again.
    undoLast.mockResolvedValueOnce(false)
    const undoPush = () =>
      act(async () => {
        press('Undo the Push')
        await new Promise(resolve => setTimeout(resolve, 5))
      })
    await undoPush()
    expect(panel().textContent).toContain('Heat Check')
    await undoPush()
    expect(panel().textContent).toContain('1 use spent')
    expect(panel().textContent).not.toContain('Heat Check')
  })

  test('Roll lists what there is to roll; the plain d20 rolls at once', async () => {
    const { calls } = sheet()
    press('Roll')
    const text = panel().textContent ?? ''
    for (const name of ['Mini Mortar', 'Escape Hatch', 'Survey Scanner', 'Just the d20'])
      expect(text).toContain(name)
    expect(text).not.toContain('At 0')
    press(/^Just the d20/)
    await screen.findByRole('status')
    expect(calls).toEqual([])
  })

  test('at 0 SP its damage table comes first', () => {
    sheet({ currentSP: 0 })
    press('Roll')
    expect(panel().textContent).toContain('At 0 SP')
    expect(panel().textContent?.indexOf('Critical Damage')).toBeLessThan(
      panel().textContent?.indexOf('Mini Mortar') ?? 0
    )
  })

  test('an action with nothing to roll is used: it spends, and shows no die', async () => {
    const { calls, post } = sheet({ modules: ['evasion-protocols'] })
    press('Roll')
    press(/^Evasion Protocols/)
    fireEvent.click(within(panel()).getByRole('button', { name: 'Use' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('spent'))
    expect(calls).toHaveLength(1)
    expect(post).not.toHaveBeenCalled()
    expect(panel().querySelector('.su-steps__die')).toBeNull()
  })

  test('at 0 SP the row’s own press rolls the table that is due', async () => {
    sheet({ currentSP: 0 }, undefined, { children: <Due /> })
    press('Roll Critical Damage')
    await screen.findByRole('status')
    expect(panel().textContent).toContain('Critical Damage')
  })

  // C3: full Heat asks for a Heat Check, and overloads only where that fails.
  const heatCheck = async (die: number, currentHeat: number) => {
    const { calls } = sheet({ currentHeat }, undefined, { children: <Due />, die })
    press('Roll Heat Check')
    const said = await cameTo()
    expect(calls).toEqual([])
    return said
  }

  test('a Heat Check over the Heat holds, and a 20 always does', async () => {
    expect(await heatCheck(12, 6)).toContain('The reactor holds')
    cleanup()
    expect(await heatCheck(20, 25)).toContain('The reactor holds')
    expect(screen.queryByRole('button', { name: /^Roll Reactor/ })).toBeNull()
  })

  test('a Heat Check that fails leads to the overload', async () => {
    expect(await heatCheck(6, 6)).toContain('The reactor overloads')
    await Promise.resolve()
    press('Roll Reactor Overload')
    await waitFor(() => expect(panel().textContent).toContain('on Reactor Overload'))
  })

  test('what cannot be paid cannot be rolled, and says why', () => {
    sheet({ currentEP: 1 })
    press('Roll')
    press(/^Survey Scanner/)
    expect(screen.getByRole('alert').textContent).toBe('Not enough EP: 1 left.')
    const roll = within(panel()).getByRole('button', { name: 'Roll' })
    expect(roll.getAttribute('aria-disabled') === 'true' || roll.hasAttribute('disabled')).toBe(
      true
    )
  })

  test('a sheet that cannot save now rolls nothing that costs', () => {
    sheet({}, undefined, { live: false, canWrite: false })
    press('Attack with Mini Mortar')
    expect(screen.getByRole('alert').textContent).toBe('Changes cannot be saved right now.')
  })

  test('offline, a roll that costs is paid, and Undo waits for the Change Log', async () => {
    const { calls } = sheet({}, undefined, { live: false })
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    await screen.findByRole('status')
    expect(calls).toHaveLength(1)
    expect(screen.queryAllByRole('button', { name: 'Undo' })).toHaveLength(0)
  })

  test('two presses of Push make one Heat Check', async () => {
    const { store, calls } = sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    const push = await screen.findByRole('button', { name: /^Push/ })
    await Promise.resolve()
    // The server has yet to answer: the store holds the old Heat.
    let answer: () => void = () => undefined
    const update = store.update
    const held = mock(async (...args: Parameters<typeof update>) => {
      await new Promise<void>(resolve => {
        answer = resolve
      })
      return update(...args)
    })
    Object.assign(store, { update: held })
    fireEvent.click(push)
    await waitFor(() => expect(held).toHaveBeenCalledTimes(1))
    fireEvent.click(push)
    await act(async () => {
      await new Promise(settle => setTimeout(settle, 5))
      answer()
    })
    await screen.findByRole('button', { name: 'Undo the Push' })
    expect(held).toHaveBeenCalledTimes(1)
    expect(calls).toHaveLength(2)
  })

  test('Undo goes once the sheet has a newer change', async () => {
    sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    await screen.findByRole('button', { name: 'Undo' })
    act(() => noteMade({ id: 'newer', unitId: 'mech-roll-1', source: 'live-sheet' }))
    expect(screen.queryAllByRole('button', { name: 'Undo' })).toHaveLength(0)
    expect(panel().textContent).toContain('1 use spent, 4 left.')
  })

  test('so does an older result gone Back to', async () => {
    sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    await screen.findByRole('button', { name: 'Undo' })
    await Promise.resolve()
    press('Attack with Mini Mortar')
    act(() => noteMade({ id: 'newer', unitId: 'mech-roll-1', source: 'live-sheet' }))
    press('Back')
    expect(await cameTo()).toContain('12')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  test('closed while its dice load, a roll is dropped: nothing is spent', async () => {
    const { calls } = sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    press('Close')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    expect(calls).toEqual([])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  test('a mech that cannot act rolls nothing but its Escape', () => {
    sheet({ conditions: ['Shutdown'] })
    press('Attack with Mini Mortar')
    expect(panel().textContent).toContain('The Mech is Shut down.')
    const roll = within(panel()).getByRole('button', { name: 'Roll' }) as HTMLButtonElement
    expect(roll.disabled).toBe(true)
    press('Back')
    press(/^Escape Hatch/)
    expect(screen.queryByText('The Mech is Shut down.')).toBeNull()
  })

  test('a weapon broken while its check is open cannot be rolled', async () => {
    const mech = mechFixture({ id: 'mech-roll-2', chassisRef: 'mazona', systems: [MORTAR] })
    const { store, calls } = stubStore(mech)
    const at = (now: Mech) => (
      <SheetRoll
        unit={{ kind: 'mech', mech: now, pilot: null, pilotIsTheirs: false, crawler: null }}
        canWrite
        store={store as never}
        undo={null}
        rollFor={dice(12)}
      >
        <Weapon />
      </SheetRoll>
    )
    const { rerender } = render(at(mech))
    press('Attack with Mini Mortar')
    rerender(at({ ...mech, systemConditions: { [MORTAR]: 'damaged' } }))
    expect(panel().textContent).toContain('That’s damaged or gone now.')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    expect(calls).toEqual([])
  })

  test('the list says the Heat a weapon makes', () => {
    sheet({ systems: ['green-laser'] })
    press('Roll')
    expect(screen.getByRole('button', { name: /^Green Laser/ }).textContent).toContain('+2 Heat')
  })

  test('a Scene scales the Heat a roll makes', () => {
    const mech = mechFixture({ id: 'mech-roll-3', chassisRef: 'mazona', systems: ['green-laser'] })
    const units = { store: stubStore(mech).store as never, pilot: null, mech, crawler: null }
    const [laser] = rollChoices({
      kind: 'mech',
      mech,
      pilot: null,
      pilotIsTheirs: false,
      crawler: null
    }).attacks
    if (!laser) throw new Error('no Green Laser')
    expect(rollCost(units, laser, leastOf(laser), 2).parts).toEqual(['+4 Heat'])
  })

  test('a cost of X is asked, then paid', async () => {
    const { calls } = sheet({ modules: ['mech-scrambler'] })
    press('Roll')
    press(/^Mech Scrambler/)
    expect(calls).toEqual([])
    expect(panel().textContent).toContain('EP to spend')
    expect(panel().textContent).toContain('Spends 2 EP, leaves 3')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    await screen.findByRole('status')
    expect(calls[0]?.patch).toMatchObject({ currentEP: 3 })
  })

  test('left for another page while its dice load, a roll is dropped', async () => {
    const { calls } = sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    cleanup()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(calls).toEqual([])
  })

  test('closed while a Push saves, its result opens again with what it came to', async () => {
    sheet()
    press('Attack with Mini Mortar')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    const push = await screen.findByRole('button', { name: /^Push/ })
    await Promise.resolve()
    await act(async () => {
      fireEvent.click(push)
      // The dice are in; the write is out.
      for (let i = 0; i < 4; i++) await Promise.resolve()
      press('Close')
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    expect(screen.queryAllByRole('button', { name: /^Push/ })).toHaveLength(0)
  })

  test('a cost paid for three targets rolls three times', async () => {
    const { calls } = sheet({ modules: ['mech-scrambler'], currentEP: 6 })
    press('Roll')
    press(/^Mech Scrambler/)
    const more = within(panel()).getByRole('button', { name: /increase|add|\+/i })
    fireEvent.click(more)
    fireEvent.click(more)
    fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
    for (let left = 2; left > 0; left--) {
      const next = await screen.findByRole('button', { name: 'Roll the next one' })
      await act(async () => {
        await Promise.resolve()
        fireEvent.click(next)
        await new Promise(resolve => setTimeout(resolve, 5))
      })
    }
    expect(screen.queryByRole('button', { name: 'Roll the next one' })).toBeNull()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.patch).toMatchObject({ currentEP: 0 })
  })

  test('a crawler’s weapon rolls at once, for nothing', async () => {
    const crawler = crawlerFixture({ id: 'c-roll', systems: [MORTAR, 'blue-beam-laser'] })
    const { calls } = sheet({}, { kind: 'crawler', crawler })
    press('Attack with Mini Mortar')
    expect(await cameTo()).toContain('12')
    press('Done')
    press('Roll')
    press(/^Blue Beam Laser/)
    expect(await cameTo()).toContain('12')
    expect(calls).toEqual([])
  })

  test('Escape closes it and gives the keyboard back', () => {
    sheet()
    const attack = screen.getByRole('button', { name: 'Attack with Mini Mortar' })
    attack.focus()
    fireEvent.click(attack)
    fireEvent.keyDown(panel(), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(attack)
  })

  test('a broken weapon has no Attack', () => {
    sheet({ systemConditions: { [MORTAR]: 'damaged' } })
    expect(screen.queryByRole('button', { name: /^Attack/ })).toBeNull()
  })

  test('a sheet only read has no Roll and no Attack', () => {
    sheet({}, null)
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})

test('a table in an opened row reads on the sheet, and rolls where there is no Roll', async () => {
  const { resolveSystem } = await import('../../../lib/rules/mechItems')
  const hatch = resolveSystem('escape-hatch')
  if (!hatch) throw new Error('fixture: no Escape Hatch')
  const mech = mechFixture({ id: 'm', chassisRef: 'mazona', systems: ['escape-hatch'] })
  const alone = render(<RowRules entity={hatch} />)
  expect(alone.queryAllByRole('button', { name: /roll/i }).length).toBeGreaterThan(0)
  alone.unmount()
  render(
    <SheetRoll
      unit={{ kind: 'mech', mech, pilot: null, pilotIsTheirs: false, crawler: null }}
      canWrite
      store={stubStore(mech).store as never}
      undo={null}
    >
      <RowRules entity={hatch} />
    </SheetRoll>
  )
  expect(screen.getAllByRole('button', { name: /roll/i }).map(b => b.textContent)).toEqual(['Roll'])
})

test('a table the steps do not get to keeps its Roll in its row', () => {
  const mech = mechFixture({
    id: 'm',
    chassisRef: 'mazona',
    systems: ['escape-hatch', 'prawn-sifter'],
    modules: ['reactor-safety-protocols']
  })
  const unit = mechUnit(mech)
  const choices = rollChoices(unit)
  const names = [...choices.attacks, ...choices.uses].map(action => action.ownerName)
  expect(names).toContain('Escape Hatch')
  expect(names).not.toContain('Prawn Sifter')
  expect(names).not.toContain('Reactor Safety Protocols')
  const tables = tablesReached(unit)
  expect(tables.has('Escape Hatch')).toBe(true)
  expect(tables.has('Prawn Sifter')).toBe(false)
  expect(tables.has('Reactor Safety Protocols')).toBe(false)
})

test('a pilot with no crawler linked rolls at the Tech Level on their own sheet', () => {
  const pilot = pilotFixture({ id: 'p', crawlerLevel: 4 })
  expect(techLevelOf({ kind: 'pilot', pilot, crawler: null })).toBe(4)
})

const owners = (actions: ReturnType<typeof rollChoices>['uses']) =>
  actions.map(action => action.ownerName)

test('a broken item’s table rolls nowhere: its row still only reads', () => {
  const mech = mechFixture({
    id: 'mech-rolls',
    modules: ['survey-scanner'],
    moduleConditions: { 'survey-scanner': 'damaged' }
  })
  expect(owners(rollChoices(mechUnit(mech)).uses)).not.toContain('Survey Scanner')
  expect(tablesReached(mechUnit(mech)).has('Survey Scanner')).toBe(true)
})

test('an item that only speaks of a roll has no Use', () => {
  const mech = mechFixture({ id: 'mech-rolls', systems: ['chimerium-harvester'] })
  const { attacks, uses } = rollChoices(mechUnit(mech))
  expect(owners([...attacks, ...uses])).not.toContain('Chimerium Harvester')
})

test('Heat printed as dice is asked, never paid as 1 unasked', () => {
  const mech = mechFixture({ id: 'mech-rolls', systems: ['experimental-particle-beam-cannon'] })
  const [cannon] = rollChoices(mechUnit(mech)).attacks
  if (!cannon) throw new Error('no cannon')
  expect(asks(cannon).heat).toBe(true)
  expect(rollEconomy(cannon, { ...leastOf(cannon), heat: 7 }, 1).heat).toBe(7)
})

test('a pilot’s gear: two of one weapon are one line, and damage in its text attacks', () => {
  const pilot = pilotFixture({
    id: 'pilot-rolls',
    equipment: ['improvised-melee-weapon', 'improvised-melee-weapon', 'custom-sniper-rifle']
  })
  const { attacks } = rollChoices({ kind: 'pilot', pilot, crawler: null })
  expect(owners(attacks).filter(name => name === 'Improvised Melee Weapon')).toHaveLength(1)
  expect(owners(attacks)).toContain('Custom Sniper Rifle')
})

test('a weapon picked on the Armament Bay’s own choice attacks', () => {
  const crawler = crawlerFixture({
    id: 'crawler-rolls',
    systems: [],
    bayChoices: { 'armament-bay': { 'weapon-choice': ['120mm Cannon'] } }
  })
  const { attacks } = rollChoices({ kind: 'crawler', crawler })
  expect(owners(attacks)).toEqual(['120mm Cannon'])
})

test('the Siege Ram’s X is Heat: it attacks, and no EP is asked', () => {
  const mech = mechFixture({ id: 'mech-rolls', chassisRef: 'gatecrasher' })
  const ram = rollChoices(mechUnit(mech)).attacks.find(({ name }) => name === 'Siege Ram')
  if (!ram) throw new Error('no Siege Ram')
  expect(asks(ram)).toEqual({ heat: true, cost: false })
  expect(rollEconomy(ram, { heat: 4, cost: 1 }, 1)).toMatchObject({ heat: 4, epCost: 0 })
})

test('a Trade Caravan’s Trading Bay rolls on its own table', () => {
  const trading = (type: string) =>
    rollChoices({
      kind: 'crawler',
      crawler: crawlerFixture({
        id: 'crawler-rolls',
        type,
        crawlerBays: [{ bayRef: 'trading-bay' }]
      })
    }).bays
  expect(trading('trade-caravan')).toEqual([{ name: 'Trading Bay', table: 'Improved Trading Bay' }])
  expect(trading('augmented')).toEqual([{ name: 'Trading Bay', table: 'Trading Bay' }])
})

test('an action that speaks of another’s roll is paid for, not rolled; one that has you roll is', () => {
  const mech = mechFixture({
    id: 'mech-rolls',
    modules: ['reactor-overload', 'evasion-protocols'],
    systems: ['hydraulic-shunter']
  })
  const { attacks, uses } = rollChoices(mechUnit(mech))
  const rolls = [...attacks, ...uses].map(action => [action.name, rolled(action)])
  expect(rolls).toContainEqual(['Reactor Overload', false])
  expect(rolls).toContainEqual(['Evasion Protocols', false])
  expect(rolls).toContainEqual(['Hydraulic Shunter', true])
})

test('an attack told by its hit is rolled; a setup note’s roll is not', () => {
  const pilot = pilotFixture({
    id: 'pilot-rolls',
    abilities: ['chassis-modder'],
    equipment: ['tranquiliser-rifle']
  })
  const mech = mechFixture({
    id: 'mech-rolls',
    chassisRef: 'mazona',
    systems: ['rad-wave-generator', 'auto-repair-droid'],
    modules: ['pinpoint-targeter', 'weapon-link'],
    moddedChassisAbility: 'siege-ram'
  })
  const names = (unit: RollUnit) => {
    const { attacks, uses } = rollChoices(unit)
    return [...attacks, ...uses].map(({ name }) => name)
  }
  expect(names({ kind: 'pilot', pilot, crawler: null })).toContain('Tranquiliser Rifle')
  const mechs = names({ ...mechUnit(mech), pilot } as RollUnit)
  for (const name of ['Rad Wave Generator', 'Pinpoint Targeter', 'Weapon Link', 'Siege Ram'])
    expect(mechs).toContain(name)
  expect(mechs).not.toContain('Auto-Repair Droid')
})

test('one payment rolls for each attack it covers', () => {
  const mech = mechFixture({
    id: 'mech-rolls',
    systems: ['rotary-minigun'],
    modules: ['multi-targeter', 'weapon-link', 'alpha-strike-module']
  })
  const { attacks, uses } = rollChoices(mechUnit(mech))
  const named = (name: string) => {
    const found = [...attacks, ...uses].find(action => action.name === name)
    if (!found) throw new Error(`no ${name}`)
    return found
  }
  const picks = { heat: 3, cost: 4 }
  expect(rollsLeft(named('Rotary Minigun'), picks)).toBe(1)
  expect(rollsLeft(named('Multi-Targeter'), picks)).toBe(3)
  expect(rollEconomy(named('Multi-Targeter'), picks, 1).epCost).toBe(4)
  expect(rollsLeft(named('Weapon Link'), picks)).toBe(2)
  // Its EP and its Heat are one number: the weapons fired.
  expect(asks(named('Alpha Strike Module'))).toEqual({ cost: true, heat: false })
  expect(rollEconomy(named('Alpha Strike Module'), picks, 1)).toMatchObject({ epCost: 4, heat: 4 })
})

test('targets that share a roll have one; an Ally rolls their own', () => {
  const pilot = pilotFixture({
    id: 'pilot-rolls',
    abilities: ['worm', 'omega-strike', 'meld-form'],
    currentHP: 0
  })
  const { due, attacks, uses } = rollChoices({ kind: 'pilot', pilot, crawler: null })
  expect(due).toBe('Critical Injury')
  const left = Object.fromEntries(
    [...attacks, ...uses].map(action => [action.name, rollsLeft(action, { heat: 1, cost: 3 })])
  )
  expect(left).toMatchObject({ Worm: 0, 'Omega Strike': 0, 'Meld Form': 1 })
  const [first] = attacks
  if (!first) throw new Error('no attack')
  const units = { store: stubStore(pilot).store as never, pilot, mech: null, crawler: null }
  expect(rollCost(units, first, leastOf(first), 1).down).toContain('at 0 HP')
})

test('a working Meld Regenerator, and an added Reinforced Chassis, replace Critical Damage', () => {
  const down = { id: 'mech-rolls', chassisRef: 'gatecrasher', currentSP: 0 }
  const regenerator = mechFixture({ ...down, modules: ['meld-regenerator'] })
  expect(rollChoices(mechUnit(regenerator)).due).toBe('Nanite Reconstruction')
  const pilot = pilotFixture({ id: 'pilot-rolls', abilities: ['chassis-modder'] })
  const modded = mechFixture({ ...down, moddedChassisAbility: 'reinforced-chassis' })
  expect(rollChoices({ ...mechUnit(modded), pilot } as RollUnit).due).toBe('Reinforced Chassis')
})

test('a Jackhammer at 0 SP rolls on its own Critical Damage table', () => {
  const mech = mechFixture({ id: 'mech-rolls', chassisRef: 'jackhammer', currentSP: 0 })
  expect(rollChoices(mechUnit(mech)).due).toBe('Reinforced Chassis')
})

test('a volley that always hits is paid for, with no roll to make', () => {
  const mech = mechFixture({ id: 'mech-rolls', systems: ['needle-missile-pod', MORTAR] })
  const { attacks } = rollChoices(mechUnit(mech))
  expect(attacks.map(action => [action.ownerName, rolled(action)])).toEqual([
    ['Needle Missile Pod', false],
    ['Mini Mortar', true]
  ])
})

test('a cost a target stops at the most targets; a 20-only table adds to the attack', () => {
  const mech = mechFixture({ id: 'mech-rolls', modules: ['mech-scrambler'] })
  const [scrambler] = rollChoices(mechUnit(mech)).uses
  if (!scrambler) throw new Error('no Mech Scrambler')
  expect(mostCost(scrambler)).toBe(8)
  const pilot = pilotFixture({ id: 'pilot-rolls', equipment: ['blinding-blue-laser-rifle'] })
  const [rifle] = rollChoices({ kind: 'pilot', pilot, crawler: null }).attacks
  if (!rifle) throw new Error('no rifle')
  expect(atTwentyTable(rifle.action)).toBe('Blinding Blue Laser Rifle')
  expect(atTwentyTable(scrambler.action)).toBeNull()
})

const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 5))))
const LASER = 'blue-beam-laser'

/** The one weapon's row, by its slug. */
function Row({ slug }: { slug: string }) {
  return <div>{useRollShortcut()({ slug })}</div>
}

test('a hit says the X the player chose', async () => {
  sheet({ systems: [LASER] }, undefined, { children: <Row slug={LASER} /> })
  press('Attack with Blue Beam Laser')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  expect(panel().textContent).toContain('Damage 1 SP')
  expect(panel().textContent).toContain('X is 1.')
})

test("a roll made among a payment's rolls goes back to those it has left", async () => {
  sheet({ modules: ['multi-targeter'], currentEP: 9 })
  press('Roll')
  press(/^Multi-Targeter/)
  fireEvent.click(within(panel()).getByRole('button', { name: /^(Increase|Add|More|\+)/ }))
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  expect(screen.getByRole('button', { name: 'Roll the next one' })).toBeDefined()
  press('Attack with Mini Mortar')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  expect(panel().textContent).toContain('1 use spent')
  press('Back to the rolls left')
  press('Roll the next one')
  await settle()
  expect(screen.queryAllByRole('button', { name: 'Roll the next one' })).toHaveLength(0)
  press('Done')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('a change made offline is not offered an Undo once the sheet is live again', async () => {
  const mech = mechFixture({ id: 'mech-roll-2', systems: [MORTAR] })
  const { store } = stubStore(mech)
  const drawn = (live: boolean) => (
    <SheetRoll
      unit={mechUnit(mech)}
      canWrite
      store={store as never}
      undo={live ? { standing: false, next: undefined, undoLast: async () => true } : null}
      rollFor={dice(12)}
    >
      <Weapon />
    </SheetRoll>
  )
  const { rerender } = render(drawn(false))
  press('Attack with Mini Mortar')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  rerender(drawn(true))
  expect(panel().textContent).toContain('1 use spent')
  expect(screen.queryAllByRole('button', { name: 'Undo' })).toHaveLength(0)
})

test('a Push undone and redone stands as it was, and is not offered again', async () => {
  const { undoLast } = sheet()
  press('Attack with Mini Mortar')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  press(/^Push/)
  await settle()
  const op = `op-${made}`
  await act(async () => void (await undoLast()))
  expect(screen.getByRole('button', { name: /^Push/ })).toBeDefined()
  // The payment is the sheet's last change again.
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined()
  act(() => stoodBack([op], false))
  expect(screen.queryAllByRole('button', { name: /^Push/ })).toHaveLength(0)
  expect(panel().textContent).toContain('Heat Check')
})

test('a Push that is refused leaves the payment to undo', async () => {
  const { store } = sheet()
  press('Attack with Mini Mortar')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  const update = store.update
  Object.assign(store, {
    update: async (...args: Parameters<typeof update>) => {
      await update(...args)
      return unmadeUnless([{ id: `op-${made}` }], Promise.reject(new Error('refused')))
    }
  })
  press(/^Push/)
  await settle()
  expect(panel().textContent).not.toContain('Heat Check')
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined()
})

test('after an Undo, Back from the next check is the list, and a field in use keeps the focus', async () => {
  const { undoLast } = sheet({}, undefined, {
    children: (
      <>
        <Weapon />
        <input aria-label="Note" />
      </>
    )
  })
  press('Attack with Mini Mortar')
  fireEvent.click(within(panel()).getByRole('button', { name: 'Roll' }))
  await settle()
  screen.getByLabelText('Note').focus()
  await act(async () => void (await undoLast()))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByLabelText('Note'))
  press('Attack with Mini Mortar')
  press('Back')
  expect(panel().textContent).toContain('Just the d20')
})

test('a Mech pays and Pushes by the crawler its pilot crews, not the one it is docked in', () => {
  const pilot = pilotFixture({ id: 'pilot-crew' })
  const theirs = crawlerFixture({ id: 'crawler-crew' })
  const { store } = stubStore(pilot, theirs)
  const link = { type: 'pilot-to-crawler', from: { id: pilot.id }, to: { id: theirs.id } }
  const linked = { ...store, softLinks: [link] } as never
  expect(crewedBy(linked, pilot)?.id).toBe('crawler-crew')
  expect(crewedBy(linked, null)).toBeNull()
})

test('the panel leaves the keyboard in a field gone to since the press', async () => {
  sheet({}, undefined, {
    children: (
      <>
        <Weapon />
        <input aria-label="Note" />
      </>
    )
  })
  press('Attack with Mini Mortar')
  const roll = within(panel()).getByRole('button', { name: 'Roll' })
  expect(document.activeElement).toBe(roll)
  // Enter still held from the row presses nothing here.
  expect(fireEvent.keyDown(roll, { key: 'Enter', repeat: true })).toBe(false)
  fireEvent.click(roll)
  screen.getByLabelText('Note').focus()
  await settle()
  expect(panel().textContent).toContain('1 use spent')
  expect(document.activeElement).toBe(screen.getByLabelText('Note'))
})
