/**
 * Tests for the resolve — `useActionsDeck` driving `PlayResolveSteps`, the
 * steps an action's Compact opens in (play.md §5). Verifies opening an action
 * offers Activate + Roll, Activate writes the EP/uses patch through the store,
 * Roll reads a Core Mechanic band, Apply never auto-writes a destructive
 * outcome, Hot(X) and EP-or-AP drive the activation, unrecorded live stats
 * count as full, Push stops at the Heat Cap, and the resolve in progress is
 * the seat's: every step is written to it, and a seat that already holds a
 * roll reopens on it.
 *
 * Reference content needs the ORM, so preload('all') runs once. A system with a
 * real EP cost is picked from the loaded set so the Activate write is exercised.
 */

import { beforeAll, describe, expect, spyOn, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { SeatResolving } from 'game-domain/schemas/seat'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import {
  mechMaxEP,
  mechMaxHeat,
  mechMaxSP,
  pilotMaxAP,
  resolveChassisRef
} from 'salvageunion-reference/rules'
import { mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { hydrateStores } from '../../components/__tests__/hydrateStores'
import { makeEntityStoreMock } from '../../components/__tests__/mockEntityStore'
import { ToasterMount } from '../../components/index'
import { buildMechActions, buildPilotActions } from '../../lib/rules/actionList'
import { hasCurrencyChoice, hasVariableHot } from '../../lib/rules/actionPatches'
import { actionEconomy, itemEconomy, resolveModule, resolveSystem } from '../../lib/rules/mechItems'
import type { ActionsDeckProps, ResolveModel } from '../actionsDeck.model'
import { PlayResolveSteps } from '../PlayResolveSteps'
import type { PlayStore } from '../play.model'
import type { PlayRoll } from '../playRolls.model'
import { onPlayRoll } from '../playRolls.model'
import { useActionsDeck } from '../useActionsDeck'
import type { StoreCall as Call } from './stubStore'
import { stubStore } from './stubStore'

beforeAll(hydrateStores)

let costedSystemId = ''
/** A system with a variable-Hot ('X') action → drives the Hot(X) stepper test. */
let varHotSystem: { id: string; actionName: string } | null = null
/** A module with an 'EP or AP' action → drives the cost-radio test. */
let epApModule: { id: string; actionName: string } | null = null
beforeAll(async () => {
  // A system whose primary action costs EP → Activate produces a currentEP patch.
  for (const sys of SalvageUnionReference.Systems.all()) {
    if (!sys.id) continue
    const resolved = resolveSystem(getEntitySlug(sys))
    if (resolved && itemEconomy(resolved).epCost > 0) {
      costedSystemId = getEntitySlug(sys)
      break
    }
  }
  // A system carrying a variable-Hot ('X') action (for the Hot(X) stepper).
  for (const sys of SalvageUnionReference.Systems.all()) {
    if (!sys.id) continue
    const resolved = resolveSystem(getEntitySlug(sys))
    const acts = resolved ? (SalvageUnionReference.resolveActions(resolved) ?? []) : []
    const hit = acts.find(a => !a.hidden && hasVariableHot(a))
    if (hit) {
      varHotSystem = { id: getEntitySlug(sys), actionName: hit.name }
      break
    }
  }
  // A module carrying an 'EP or AP' action (for the EP/AP cost radios).
  for (const mod of SalvageUnionReference.Modules.all()) {
    if (!mod.id) continue
    const resolved = resolveModule(getEntitySlug(mod))
    const acts = resolved ? (SalvageUnionReference.resolveActions(resolved) ?? []) : []
    const hit = acts.find(a => !a.hidden && hasCurrencyChoice(a) && a.activationCost === 1)
    if (hit) {
      epApModule = { id: getEntitySlug(mod), actionName: hit.name }
      break
    }
  }
})

function makeMech(): Mech {
  return mechFixture({
    id: 'm1',
    name: 'Rig',
    chassisRef: 'unknown-chassis',
    systems: [costedSystemId],
    currentEP: 6,
    currentHeat: 0
  })
}

/**
 * The deck's dice, injected: every die shows 14. A Core Mechanic Success; a
 * Heat Check at Heat 14 or more overloads, and Reactor Overload 14 Overheats.
 */
const rollFourteen: NonNullable<ActionsDeckProps['rollFor']> = async () => () => 14

/** Click a resolve control whose handler rolls, and let the (async) dice land. */
async function clickRolling(text: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByText(text))
  })
}

/** Activate, and let its write land: the resolve moves on only once it has. */
async function clickActivate(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Activate\b/ }))
  })
}

/**
 * The resolve as an action's Compact opens it: a button per action in the deck
 * (each Compact's Use), the steps of the open one under them, with the seat's
 * `resolving` held in component state as `useSeat`'s optimistic update holds
 * it. `written` records every write to the seat.
 */
function ActionsDeck({
  initial = null,
  written = [],
  situation = 'boarded',
  ...props
}: Omit<ActionsDeckProps, 'resolving' | 'onResolving' | 'situation'> & {
  situation?: ActionsDeckProps['situation']
  initial?: SeatResolving | null
  written?: (SeatResolving | null)[]
}) {
  const [resolving, setResolving] = useState<SeatResolving | null>(initial)
  const deck = useActionsDeck({
    rollFor: rollFourteen,
    ...props,
    situation,
    resolving,
    onResolving: next => {
      written.push(next)
      setResolving(next)
    }
  })
  const onFoot = situation === 'onFoot'
  const actions = [
    ...(onFoot || !props.mech ? [] : buildMechActions(props.mech)),
    ...(props.pilot ? buildPilotActions(props.pilot) : [])
  ]
  const view = deck.resolve
  return (
    <>
      <ul aria-label="Deck">
        {actions.map(a => (
          <li key={a.key}>
            <button type="button" aria-label={`Resolve ${a.name}`} onClick={() => deck.open(a.key)}>
              {a.name}
            </button>
          </li>
        ))}
      </ul>
      {view.kind === 'resolve' ? (
        <>
          <button type="button" onClick={view.onBack}>
            Cancel
          </button>
          <PlayResolveSteps view={view} canWrite />
        </>
      ) : view.kind === 'orphan' ? (
        <p>
          {view.text}
          <button type="button" onClick={view.onClear}>
            Clear
          </button>
        </p>
      ) : null}
    </>
  )
}

function renderDeck(mech: Mech, store: PlayStore) {
  return render(<ActionsDeck mech={mech} store={store} />)
}

/** Each action's Use: the button named "Resolve <action>". */
function deckCards(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('ul[aria-label="Deck"] button')]
}

/** The action a deck button resolves. */
function deckLabel(el: HTMLElement): string | undefined {
  return el.getAttribute('aria-label')?.replace(/^Resolve /, '')
}

/** Use the action whose name matches exactly. */
function clickActionByName(container: HTMLElement, name: string) {
  const card = deckCards(container).find(el => deckLabel(el) === name)
  fireEvent.click(card as Element)
}

/** Click the deck card for the system's primary (EP-costed) action. */
function clickPrimaryAction(container: HTMLElement): { epCost: number } {
  const item = resolveSystem(costedSystemId)
  if (!item) throw new Error(`unresolved system ${costedSystemId}`)
  const actions = SalvageUnionReference.resolveActions(item) ?? []
  const primary = actions.find(a => typeof a.activationCost === 'number') ?? actions[0]
  const card = deckCards(container).find(el => deckLabel(el) === (primary?.name ?? ''))
  fireEvent.click(card as Element)
  const epCost = typeof primary?.activationCost === 'number' ? primary.activationCost : 0
  return { epCost }
}

/** Heat for one activation at a picked X. */
const heatAt = (action: Parameters<typeof actionEconomy>[0], x: number) =>
  actionEconomy(action, x).heat

describe('the resolve', () => {
  test('an attack leads with Roll the die, which pays it: no second Activate (r5 A16)', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: ['red-laser'],
      currentHeat: 0
    })
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickActionByName(container, 'Red Laser')
    expect(screen.queryByRole('button', { name: /^Activate\b/ })).toBeNull()
    expect(screen.getByText(/^Roll the die spends/)).toBeTruthy()
    await clickRolling('Roll the Die')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.patch.currentHeat).toBe(1)
  })

  test('using an action opens its resolve with Activate + Roll', () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    expect(screen.getByRole('button', { name: /^Activate\b/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' })).toBeTruthy()
  })

  test('Activate writes the EP-spend patch through the store', async () => {
    const mech = makeMech()
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    const { epCost } = clickPrimaryAction(container)
    await clickActivate()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('mech')
    expect(calls[0]?.patch.currentEP).toBe(Math.max(0, 6 - epCost))
  })

  test('Roll marks its Core Mechanic band on the table', async () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    expect(container.querySelector('.su-roll [aria-current="true"]')).toBeNull()
    await clickRolling('Roll the Die')
    expect(container.querySelector('.su-roll [aria-current="true"]')).toBeTruthy()
    expect(container.querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
  })

  test('the roll and Apply are spoken by a live region mounted before the roll', async () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    const live = container.querySelector('.su-play-resolve > [aria-live="polite"]')
    expect(live?.textContent).toBe('')
    await clickRolling('Roll the Die')
    expect(live?.textContent).toMatch(/^Rolled 14: \S/)
    // A Success writes nothing: no Apply (r6 A5); the row's close finishes it.
    expect(screen.queryByText('Apply')).toBeNull()
    fireEvent.click(screen.getByText('Cancel'))
    expect(container.querySelector('.su-play-resolve')).toBeNull()
  })

  test('the resolve offers Cancel / Start over, and no Apply: a roll writes nothing', async () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    expect(screen.getByText('Cancel')).toBeTruthy()
    expect(screen.getByText('Start over')).toBeTruthy()
    expect(screen.queryByText('Apply')).toBeNull()
    await clickRolling('Roll the Die')
    // A roll that writes nothing has nothing to apply (r6 A5).
    expect(screen.queryByText('Apply')).toBeNull()
    // Start over resets the resolve state (the roll readout disappears).
    fireEvent.click(screen.getByText('Start over'))
    expect(container.querySelector('.su-roll [aria-current="true"]')).toBeNull()
  })

  test('Roll the die pays the cost Activate has not, once, and says what it will spend (r4 A1)', async () => {
    const mech = makeMech()
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    const { epCost } = clickPrimaryAction(container)
    expect(screen.getByText(new RegExp(`^Roll the die spends ${epCost} EP`))).toBeTruthy()
    await clickRolling('Roll the Die')
    expect(calls).toHaveLength(1)
    expect(calls[0]?.patch.currentEP).toBe(Math.max(0, 6 - epCost))
    expect(screen.getByRole('button', { name: 'Activated ✓' })).toBeTruthy()
    // Paid, its line is unseen but keeps its place, so the table holds still.
    expect(screen.getByText(/^Roll the die spends/).style.visibility).toBe('hidden')
    // Start over keeps what was paid: the next roll spends nothing more.
    fireEvent.click(screen.getByText('Start over'))
    await clickRolling('Roll the Die')
    expect(calls).toHaveLength(1)
  })

  test('the last Use spent, the line of what Roll spends still keeps its place', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'unknown-chassis',
      systems: ['mini-mortar'],
      itemUses: { 'mini-mortar': 1 }
    })
    const { store, calls } = stubStore(mech)
    // Written back, as the replica does, so the paid Mech has no Use left.
    const live: PlayStore = {
      ...store,
      update: (type, id, patch, meta) => {
        Object.assign(mech, patch)
        return store.update(type, id, patch, meta)
      }
    }
    const { container } = renderDeck(mech, live)
    clickActionByName(container, 'Mini Mortar')
    const said = screen.getByText(/^Roll the die spends/).textContent
    await clickRolling('Roll the Die')
    expect(calls[0]?.patch).toEqual({ itemUses: { 'mini-mortar': 0 } })
    const held = screen.getByText(/^Roll the die spends/)
    expect(held.textContent).toBe(said)
    expect(held.style.visibility).toBe('hidden')
  })

  test('an action with no cost has no Activate: Roll the die alone (r4 A2)', async () => {
    const free = SalvageUnionReference.Systems.all().find(sys => {
      const resolved = sys.id ? resolveSystem(getEntitySlug(sys)) : undefined
      const acts = resolved ? (SalvageUnionReference.resolveActions(resolved) ?? []) : []
      const first = acts.find(a => !a.hidden)
      const eco = first ? actionEconomy(first) : null
      return eco !== null && eco.epCost === 0 && eco.heat === 0 && eco.maxUses === 0
    })
    if (!free) throw new Error('no system with a free action')
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'unknown-chassis',
      systems: [getEntitySlug(free)],
      currentEP: 6
    })
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    fireEvent.click(deckCards(container)[0] as Element)
    expect(screen.queryByRole('button', { name: /^Activate\b/ })).toBeNull()
    expect(screen.queryByText(/^Roll the die spends/)).toBeNull()
    await clickRolling('Roll the Die')
    expect(screen.queryByText('Apply')).toBeNull()
    expect(screen.getByText('Start over')).toBeTruthy()
    expect(calls).toHaveLength(0)
  })

  test('Activate then Roll pays once', async () => {
    const mech = makeMech()
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    await clickActivate()
    await clickRolling('Roll the Die')
    expect(calls).toHaveLength(1)
  })

  test('a roll the seat holds unpaid cannot be applied (r4 A1)', () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const key = buildMechActions(mech).find(a => typeof a.action.activationCost === 'number')?.key
    render(
      <ActionsDeck
        mech={mech}
        store={store}
        initial={{
          ref: key ?? '',
          name: 'x',
          activated: false,
          applied: false,
          roll: { roll: 14, band: 'success' }
        }}
      />
    )
    expect(screen.getByText<HTMLButtonElement>('Apply').disabled).toBe(true)
  })

  test('a Cascade Failure says the Mediator picks, at once, and writes nothing', () => {
    const mech = makeMech()
    const { store, calls } = stubStore(mech)
    const action = buildMechActions(mech)[0]
    if (!action) throw new Error('the costed system has no action')
    render(
      <ActionsDeck
        mech={mech}
        store={store}
        initial={{
          ref: action.key,
          name: action.name,
          activated: true,
          roll: { roll: 1, band: 'cascade' },
          applied: false
        }}
      />
    )
    expect(screen.queryByText('Apply')).toBeNull()
    expect(screen.getByText(/^The Mediator picks the consequence/)).toBeTruthy()
    expect(calls).toHaveLength(0)
  })

  test('Hot(X) stepper projects heat and drives the paid patch', async () => {
    expect(varHotSystem).toBeTruthy()
    const sys = varHotSystem as { id: string; actionName: string }
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'unknown-chassis',
      systems: [sys.id],
      currentEP: 6,
      currentHeat: 0,
      maxHeatOverride: 50
    })
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickActionByName(container, sys.actionName)
    const proj = container.querySelector('.su-play-deck-hotx-proj')
    expect(proj?.textContent).toContain('Heat 1/')
    fireEvent.click(screen.getByLabelText('Increase Hot'))
    expect(container.querySelector('.su-play-deck-hotx-proj')?.textContent).toContain('Heat 2/')
    // An attack has no Activate: Roll the die pays it (r5 A16); anything else activates.
    if (screen.queryByRole('button', { name: /^Activate\b/ }) === null) {
      await clickRolling('Roll the Die')
    } else await clickActivate()
    const resolvedSystem = resolveSystem(sys.id)
    if (!resolvedSystem) throw new Error(`unresolved system ${sys.id}`)
    const action = SalvageUnionReference.resolveActions(resolvedSystem)?.find(
      a => a.name === sys.actionName
    )
    if (!action) throw new Error(`missing action ${sys.actionName}`)
    const expectedHeat = heatAt(action, 2)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.patch.currentHeat).toBe(expectedHeat)
  })

  test('EP/AP cost radios: choosing AP spends the pilot AP', async () => {
    expect(epApModule).toBeTruthy()
    const mod = epApModule as { id: string; actionName: string }
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'unknown-chassis',
      modules: [mod.id],
      currentEP: 6,
      currentHeat: 0
    })
    const pilot = pilotFixture({ id: 'p1', name: 'Vex', currentAP: 5 })
    const calls: Call[] = []
    const store: PlayStore = makeEntityStoreMock({
      get: (type, id) =>
        type === 'mech' && id === mech.id
          ? mech
          : type === 'pilot' && id === pilot.id
            ? pilot
            : null,
      update: async (type, id, patch) => {
        calls.push({ type, id, patch })
        return mech
      }
    }).getState()
    const { container } = render(
      <ActionsDeck mech={mech} pilot={pilot} situation="boarded" store={store} />
    )
    clickActionByName(container, mod.actionName)
    // Both radios render; pick AP, then Activate → a pilot AP spend, not a mech write.
    const apRadio = screen.getByLabelText('1 AP')
    fireEvent.click(apRadio)
    await clickActivate()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('pilot')
    expect(calls[0]?.patch.currentAP).toBe(4)
  })
})

/**
 * An UNRECORDED live stat means unspent/undamaged, not empty. The deck's three
 * write paths each defaulted the missing value to 0, so the first Activate or
 * Push on a mech (or pilot) that had never had the field written banked the
 * spend against an empty pool and stored EP 0 / AP 0 / SP 0 — a record that
 * displayed full everywhere else, because every read path defaults to the max.
 *
 * These use a REAL chassis: `unknown-chassis` (used above) derives a max of 0,
 * which would make the assertions pass under the old behaviour too.
 */
describe('the resolve — unrecorded live stats default to full, not empty', () => {
  const CHASSIS = 'leviathan'

  test('Activate spends EP from the full pool when EP was never stored', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: CHASSIS,
      systems: [costedSystemId],
      currentHeat: 0
    })
    expect(mech.currentEP).toBeUndefined()
    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    const { epCost } = clickPrimaryAction(container)
    await clickActivate()

    const epMax = mechMaxEP(mech, resolveChassisRef(CHASSIS))
    expect(epMax).toBeGreaterThan(epCost)
    expect(calls).toHaveLength(1)
    // Not Math.max(0, 0 - epCost) === 0, which zeroes the mech's EP.
    expect(calls[0]?.patch.currentEP).toBe(epMax - epCost)
  })

  test('Activate spends AP from the full pool when AP was never stored', async () => {
    const mod = epApModule as { id: string; actionName: string }
    expect(mod).toBeTruthy()
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: CHASSIS,
      modules: [mod.id],
      currentHeat: 0
    })
    const pilot = pilotFixture({ id: 'p1', name: 'Vex' })
    expect(pilot.currentAP).toBeUndefined()
    const calls: Call[] = []
    const store: PlayStore = makeEntityStoreMock({
      get: (type, id) =>
        type === 'mech' && id === mech.id
          ? mech
          : type === 'pilot' && id === pilot.id
            ? pilot
            : null,
      update: async (type, id, patch) => {
        calls.push({ type, id, patch })
        return mech
      }
    }).getState()
    const { container } = render(
      <ActionsDeck mech={mech} pilot={pilot} situation="boarded" store={store} />
    )
    clickActionByName(container, mod.actionName)
    fireEvent.click(screen.getByLabelText('1 AP'))
    await clickActivate()

    const apMax = pilotMaxAP(pilot)
    expect(apMax).toBeGreaterThan(1)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('pilot')
    // Not Math.max(0, 0 - 1) === 0, which zeroes the pilot's AP.
    expect(calls[0]?.patch.currentAP).toBe(apMax - 1)
  })

  test('Push damages SP from the full pool when SP was never stored', async () => {
    // Leviathan is SP 76 / Heat Cap 18. Starting at Heat 16 the Push lands on
    // the cap exactly (the last Push the cap allows, Quick Ref p.233), so the
    // Heat Check's 14 overloads and Reactor Overload's 14 lands in the 11-19
    // Overheat band, which writes SP. The damage is Heat-sized, so the expected
    // write is 76 - 18 = 58, never 0.
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: CHASSIS,
      systems: [costedSystemId],
      currentHeat: 16
    })
    expect(mech.currentSP).toBeUndefined()
    const chassis = resolveChassisRef(CHASSIS)
    const spMax = mechMaxSP(mech, chassis)
    const heatAtCheck = mechMaxHeat(mech, chassis)
    expect(mech.currentHeat).toBe(heatAtCheck - 2)
    expect(spMax).toBeGreaterThan(heatAtCheck)

    const { store, calls } = stubStore(mech)
    const { container } = renderDeck(mech, store)
    clickPrimaryAction(container)
    // Push stays disabled until a roll exists (Core Book p.233).
    await clickRolling('Roll the Die')
    // A Success: Push is the quiet button that says its Heat (r7 B1).
    await clickRolling('Push · +2 Heat')

    const spWrites = calls
      .map(c => c.patch.currentSP)
      .filter((v): v is number => typeof v === 'number')
    expect(spWrites.length).toBeGreaterThan(0)
    // Not Math.max(0, 0 - heat) === 0, which records an undamaged mech at SP 0,
    // one hit from destroyed.
    for (const v of spWrites) expect(v).toBe(spMax - heatAtCheck)
  })
})

/**
 * Quick Ref p.233: a Push adds 2 Heat, and a mech never exceeds its Heat Cap,
 * so the resolve refuses a Push that would — as the Reactor row does
 * (`PlayReactorRow`), rather than re-rolling and clamping the Heat at the cap.
 */
describe('useActionsDeck — Push and the Heat Cap', () => {
  type Resolving = Extract<ResolveModel, { kind: 'resolve' }>

  /** The hook alone; `seen` holds the resolve model of the latest render. */
  function Harness({
    seen,
    situation = 'boarded',
    ...props
  }: Omit<ActionsDeckProps, 'resolving' | 'onResolving' | 'situation'> & {
    situation?: ActionsDeckProps['situation']
    seen: {
      view: ResolveModel | null
      done?: string | null
      says?: string
      /** Each render's `closesItself`, in order. */
      closes?: (string | null)[]
    }
  }) {
    const [resolving, setResolving] = useState<SeatResolving | null>(null)
    const deck = useActionsDeck({ ...props, situation, resolving, onResolving: setResolving })
    seen.view = deck.resolve
    seen.done = deck.doneKey
    if (deck.resolve?.kind === 'resolve') seen.closes?.push(deck.resolve.closesItself)
    seen.says = deck.doneSays
    const action = props.mech
      ? buildMechActions(props.mech).find(a => typeof a.action.activationCost === 'number')
      : undefined
    return (
      <button type="button" aria-label="Resolve" onClick={() => action && deck.open(action.key)}>
        Use
      </button>
    )
  }

  /** Open the costed action at `heat` on Leviathan (Heat Cap 18) and roll. */
  async function rolledAt(heat: number) {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: [costedSystemId],
      currentHeat: heat
    })
    expect(mechMaxHeat(mech, resolveChassisRef('leviathan'))).toBe(18)
    const { store, calls } = stubStore(mech)
    const seen: { view: ResolveModel | null } = { view: null }
    render(<Harness mech={mech} store={store} seen={seen} rollFor={rollFourteen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const resolve = (): Resolving => {
      if (seen.view?.kind !== 'resolve') throw new Error('no resolve open')
      return seen.view
    }
    // The roll is async (Randsum); flush it before reading the model.
    await act(async () => resolve().controls.onRoll())
    return { resolve, calls }
  }

  test('a Push whose control went off while the dice were in the air changes nothing', async () => {
    const { resolve, calls } = await rolledAt(0)
    const before = calls.length
    await act(async () => resolve().controls.push?.onPush(() => false))
    expect(calls).toHaveLength(before)
    await act(async () => resolve().controls.push?.onPush(() => true))
    expect(calls.length).toBeGreaterThan(before)
  })

  test("the resolve carries the activation's spend as numbers, for its chips", async () => {
    const { resolve } = await rolledAt(0)
    const { cost, currency } = resolve()
    expect(currency).toBe('EP')
    expect(cost.amount).toBeGreaterThan(0)
    expect(cost.heat).toBeGreaterThanOrEqual(0)
    expect(cost.uses).toBeGreaterThanOrEqual(0)
  })

  test('a Failure with no Push open stays to be read; Done closes it, its row saying the roll', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: [costedSystemId],
      currentHeat: 17
    })
    const { store } = stubStore(mech)
    const seen: { view: ResolveModel | null; done?: string | null; says?: string } = { view: null }
    const three: NonNullable<ActionsDeckProps['rollFor']> = async () => () => 3
    render(<Harness mech={mech} store={store} seen={seen} rollFor={three} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    await act(async () => {
      if (seen.view?.kind === 'resolve') seen.view.controls.onRoll()
    })
    const read = seen.view
    if (read?.kind !== 'resolve') throw new Error('the Failure closed before it was read')
    expect(read.roll?.band).toBe('failure')
    act(() => read.onBack())
    expect(seen.view?.kind).toBe('idle')
    expect(seen.done).toBeTruthy()
    expect(seen.says).toBe('Rolled 3 · Failure')
  })

  /** Roll, then Push, with the dice handed over in the order they are read. */
  async function pushed(dice: number[]) {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: [costedSystemId],
      currentHeat: 10
    })
    const { store } = stubStore(mech)
    const next: NonNullable<ActionsDeckProps['rollFor']> = async () => () => dice.shift() ?? 14
    const seen: { view: ResolveModel | null } = { view: null }
    render(<Harness mech={mech} store={store} seen={seen} rollFor={next} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    await act(async () => {
      if (seen.view?.kind === 'resolve') seen.view.controls.onRoll()
    })
    await act(async () => {
      if (seen.view?.kind === 'resolve') seen.view.controls.push?.onPush()
    })
    return seen.view?.kind === 'resolve' ? seen.view : null
  }

  test('a Push that rerolls a Failure stays open on what its Heat Check came to', async () => {
    // Roll 3; Heat Check 4 against 12, then overload 4: a System is lost; reroll 3.
    const view = await pushed([3, 4, 4, 3])
    expect(view?.roll?.roll).toBe(3)
    expect(view?.pushLog).toBeTruthy()
  })

  test('a Push whose Heat Check shuts the mech down never closes on the roll it replaces', async () => {
    const start = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: [costedSystemId],
      currentHeat: 10
    })
    // Roll 3; Heat Check 4, then overload 15: it shuts down; reroll 3.
    const dice = [3, 4, 15, 3]
    const closes: (string | null)[] = []
    const seen: { view: ResolveModel | null; closes: typeof closes } = { view: null, closes }
    /** A store that draws its write at once and lands it later, as the replica does. */
    function Live() {
      const [mech, setMech] = useState(start)
      const { store } = stubStore(mech)
      const live = {
        ...store,
        update: async (_type: string, _id: string, patch: object) => {
          flushSync(() => setMech(now => ({ ...now, ...patch })))
          await new Promise(resolve => setTimeout(resolve, 10))
        }
      } as unknown as typeof store
      return (
        <Harness
          mech={mech}
          store={live}
          seen={seen}
          rollFor={async () => () => dice.shift() ?? 14}
        />
      )
    }
    render(<Live />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    const press = (which: 'onRoll' | 'onPush') =>
      act(async () => {
        const controls = seen.view?.kind === 'resolve' ? seen.view.controls : null
        if (which === 'onRoll') controls?.onRoll()
        else controls?.push?.onPush()
        await new Promise(resolve => setTimeout(resolve, 30))
      })
    await press('onRoll')
    await press('onPush')
    expect(closes.filter(says => says !== null)).toEqual([])
    expect(seen.view?.kind === 'resolve' ? seen.view.pushLog : null).toBeTruthy()
  })

  test('a Meltdown on a Push that rerolls a Failure is still the player’s to confirm', async () => {
    expect((await pushed([3, 4, 1, 3]))?.meltdown).toBeTruthy()
  })

  test('an action with its own table rolls that, reads its row, and never closes on it', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: ['escape-hatch'],
      currentHeat: 17
    })
    const { store } = stubStore(mech)
    const asked: string[] = []
    let says: (() => string | undefined) | undefined
    const three: NonNullable<ActionsDeckProps['rollFor']> = async (table, options) => {
      asked.push(table)
      says = options?.outcome
      return () => 3
    }
    const written: (SeatResolving | null)[] = []
    const { container } = render(
      <ActionsDeck mech={mech} store={store} rollFor={three} written={written} />
    )
    clickActionByName(container, 'Escape Hatch')
    expect(screen.queryByRole('button', { name: /on Core Mechanic/ })).toBeNull()
    await clickRolling('Roll the Die')
    expect(asked).toEqual(['Escape Hatch'])
    // The Feed and the Game's log hear the row, not a bare number.
    expect(says?.()).toContain('fails to trigger')
    // Still open on its row, with nothing to Apply; the seat says which table.
    expect(container.querySelector('.su-roll [aria-current="true"]')?.textContent).toContain(
      'fails to trigger'
    )
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    expect(written.at(-1)?.roll).toEqual({ roll: 3, band: 'failure', table: 'Escape Hatch' })
  })

  test('an Escape out of a mech that cannot act offers no Push', async () => {
    for (const over of [
      { currentSP: 0 },
      { conditions: ['Shutdown'] },
      { conditions: ['Destroyed'] }
    ]) {
      const mech = mechFixture({
        id: 'm1',
        name: 'Rig',
        chassisRef: 'leviathan',
        systems: ['escape-hatch'],
        ...over
      })
      const { store } = stubStore(mech)
      const { container } = render(
        <ActionsDeck mech={mech} store={store} rollFor={async () => () => 3} />
      )
      clickActionByName(container, 'Escape Hatch')
      await clickRolling('Roll the Die')
      expect(screen.queryByRole('button', { name: /^Push/ })).toBeNull()
      cleanup()
    }
  })

  test('at Heat 17/18 Push is disabled, says why, and writes nothing', async () => {
    const { resolve, calls } = await rolledAt(17)
    const push = resolve().controls.push
    expect(push?.disabled).toBe(true)
    expect(push?.lockedReason).toBe('No Push at Heat 17/18: +2 Heat would pass the Heat Capacity.')
    calls.length = 0
    await act(async () => push?.onPush())
    expect(calls).toHaveLength(0)
    expect(resolve().pushLog).toBeNull()
  })

  test("a Push's Heat Check is its own Feed line: labelled, and what it came to (r7 A5)", async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'leviathan',
      systems: [costedSystemId],
      currentHeat: 16
    })
    const { store } = stubStore(mech)
    const asked: { table: string; label?: string; outcome?: () => string | undefined }[] = []
    const spy: NonNullable<ActionsDeckProps['rollFor']> = async (table, options) => {
      asked.push({ table, ...options })
      return () => 14
    }
    const seen: { view: ResolveModel | null } = { view: null }
    render(<Harness mech={mech} store={store} seen={seen} rollFor={spy} />)
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    await act(async () => {
      if (seen.view?.kind === 'resolve') seen.view.controls.onRoll()
    })
    await act(async () => {
      if (seen.view?.kind === 'resolve') seen.view.controls.push?.onPush()
    })
    const check = asked.find(each => each.label === 'Heat Check')
    expect(check?.table).toBe('Reactor Overload')
    // 14 against Heat 18 overloads: it says so, and which row it was.
    expect(check?.outcome?.()).toStartWith('Failed · Reactor Overload 14: ')
  })

  test('at Heat 16/18 Push is offered, and lands the Heat on the cap', async () => {
    const { resolve, calls } = await rolledAt(16)
    const push = resolve().controls.push
    expect(push?.disabled).toBe(false)
    expect(push?.lockedReason).toBeUndefined()
    calls.length = 0
    await act(async () => push?.onPush())
    expect(calls[0]?.patch.currentHeat).toBe(18)
  })
})

/**
 * The resolve in progress is the seat's (ADR-038 §2): every step goes to it, so
 * the crew watches it and a reload — a seat that already holds the roll —
 * reopens on it.
 */
describe('the resolve on the seat', () => {
  test('open, activate, roll and back are each written to the seat', async () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const written: (SeatResolving | null)[] = []
    const { container } = render(<ActionsDeck mech={mech} store={store} written={written} />)
    clickPrimaryAction(container)
    await clickActivate()
    await clickRolling('Roll the Die')
    fireEvent.click(screen.getByText('Cancel'))

    const key = buildMechActions(mech)[0]?.key
    expect(written[0]).toMatchObject({ ref: key, activated: false, applied: false })
    expect(written[1]).toMatchObject({ ref: key, activated: true })
    expect(written[2]?.roll?.roll).toBeGreaterThanOrEqual(1)
    expect(written[2]).toMatchObject({ ref: key, activated: true, applied: false })
    expect(written[3]).toBeNull()
    expect(screen.queryByText('Cancel')).toBeNull()
  })

  test('a refused Activate leaves the resolve unactivated', async () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const refusing: PlayStore = {
      ...store,
      update: async () => {
        throw new Error('refused')
      }
    }
    const quiet = spyOn(console, 'error').mockImplementation(() => undefined)
    const written: (SeatResolving | null)[] = []
    const { container } = render(<ActionsDeck mech={mech} store={refusing} written={written} />)
    clickPrimaryAction(container)
    await clickActivate()
    quiet.mockRestore()
    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({ activated: false })
  })

  test('a reload mid-resolve keeps the roll: the seat reopens the action on it', () => {
    const mech = makeMech()
    const { store, calls } = stubStore(mech)
    const action = buildMechActions(mech)[0]
    if (!action) throw new Error('the costed system has no action')
    const { container } = render(
      <ActionsDeck
        mech={mech}
        store={store}
        initial={{
          ref: action.key,
          name: action.name,
          activated: true,
          roll: { roll: 14, band: 'success' },
          applied: false
        }}
      />
    )
    expect(container.querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
    expect(screen.getByRole('button', { name: /^Activated\b/ })).toBeTruthy()
    // A Success writes nothing: no Apply waits on it (r6 A5).
    expect(screen.queryByText('Apply')).toBeNull()
    // Restoring rolls nothing and writes nothing.
    expect(calls).toHaveLength(0)
  })

  test('a seat naming an action this deck no longer has says so, and can let it go', () => {
    const mech = makeMech()
    const { store } = stubStore(mech)
    const written: (SeatResolving | null)[] = []
    render(
      <ActionsDeck
        mech={mech}
        store={store}
        written={written}
        initial={{ ref: 'gone', name: 'Crush', activated: false, applied: false }}
      />
    )
    expect(screen.getByText('Crush is no longer in this deck.')).toBeTruthy()
    fireEvent.click(screen.getByText('Clear'))
    expect(written).toEqual([null])
  })
})

describe('Area Salvage (Core Book p.248)', () => {
  const CAMP = { name: 'Raider Camp', techLevel: 2, supply: 3 }

  /** The area, recording each Supply spent; `left` is what the server answers. */
  function salvageArea(area: typeof CAMP | null, spent: string[] = []) {
    return {
      area,
      canSet: false,
      set: () => undefined,
      spend: async (pilotId: string) => {
        spent.push(pilotId)
        return area === null ? null : { techLevel: area.techLevel, supply: area.supply - 1 }
      }
    }
  }

  test('every pilot has it, and it rolls the Area Salvage table, not the Core Mechanic', () => {
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store } = stubStore(pilot)
    const { container } = render(
      <ActionsDeck
        mech={null}
        pilot={pilot}
        situation="onFoot"
        store={store}
        salvageArea={salvageArea(CAMP)}
      />
    )
    clickActionByName(container, 'Area Salvage')
    expect(screen.getByRole('button', { name: 'Roll the die on Area Salvage' })).toBeTruthy()
    expect(screen.getByText('Raider Camp · Tech 2 · Supply 3')).toBeTruthy()
  })

  test('Boarded, Roll spends Supply first and Apply loads the Scrap into Cargo', async () => {
    const mech = mechFixture({ id: 'm1', name: 'Rig', chassisRef: 'mule', cargoLots: [] })
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store, calls } = stubStore(mech, pilot)
    const spent: string[] = []
    const { container } = render(
      <>
        <ActionsDeck
          mech={mech}
          pilot={pilot}
          store={store}
          salvageArea={salvageArea(CAMP, spent)}
        />
        <ToasterMount />
      </>
    )
    clickActionByName(container, 'Area Salvage')
    await clickRolling('Roll the Die')
    expect(spent).toEqual(['p1'])
    fireEvent.click(screen.getByText('Apply'))
    const cargo = calls.find(c => c.type === 'mech' && 'cargoLots' in c.patch)
    expect(cargo?.patch.cargoLots).toEqual([
      expect.objectContaining({ cat: 'SCRAP', tl: 2, qty: 3, units: 3 })
    ])
    // Apply finishes it like any other action (LG-12): the resolve closes, and
    // what was loaded is said by a toast.
    expect(container.querySelector('.su-play-resolve')).toBeNull()
    expect(await screen.findByText('3 Tech 2 Scrap into Rig’s Cargo.')).toBeTruthy()
  })

  test('Boarded in a Shut down mech, the pilot does it: AP spent, and nothing on the mech', async () => {
    const mech = mechFixture({
      id: 'm1',
      name: 'Rig',
      chassisRef: 'mule',
      cargoLots: [],
      conditions: ['Shutdown']
    })
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store, calls } = stubStore(mech, pilot)
    const { container } = render(
      <ActionsDeck mech={mech} pilot={pilot} store={store} salvageArea={salvageArea(CAMP)} />
    )
    clickActionByName(container, 'Area Salvage')
    await clickRolling('Roll the Die')
    fireEvent.click(screen.getByText('Apply'))
    expect(calls.filter(c => c.type === 'mech')).toHaveLength(0)
    expect(calls.some(c => c.type === 'pilot' && 'currentAP' in c.patch)).toBe(true)
    expect(calls.some(c => c.type === 'pilot' && 'genericInventory' in c.patch)).toBe(true)
  })

  test('a mech that goes Down between Roll and Apply still carries what it paid for', async () => {
    const mech = mechFixture({ id: 'm1', name: 'Rig', chassisRef: 'mule', cargoLots: [] })
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store, calls } = stubStore(mech, pilot)
    const deck = (over: Partial<typeof mech>) => (
      <ActionsDeck
        mech={{ ...mech, ...over }}
        pilot={pilot}
        store={store}
        salvageArea={salvageArea(CAMP)}
      />
    )
    const { container, rerender } = render(deck({}))
    clickActionByName(container, 'Area Salvage')
    await clickRolling('Roll the Die')
    rerender(deck({ currentSP: 0 }))
    fireEvent.click(screen.getByText('Apply'))
    expect(calls.some(c => c.type === 'mech' && 'cargoLots' in c.patch)).toBe(true)
    expect(calls.some(c => 'genericInventory' in c.patch)).toBe(false)
  })

  test('on foot, the Scrap goes into the pilot’s inventory at three Slots each', async () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store, calls } = stubStore(pilot)
    const { container } = render(
      <>
        <ActionsDeck
          mech={null}
          pilot={pilot}
          situation="onFoot"
          store={store}
          salvageArea={salvageArea(CAMP)}
        />
        <ToasterMount />
      </>
    )
    clickActionByName(container, 'Area Salvage')
    await clickRolling('Roll the Die')
    fireEvent.click(screen.getByText('Apply'))
    const carried = calls.find(c => c.type === 'pilot' && 'genericInventory' in c.patch)
    // Six Slots carry two Scrap of the three found.
    expect(carried?.patch.genericInventory).toEqual([
      expect.objectContaining({ name: 'Tech 2 Scrap', slotCost: 3, qty: 2 })
    ])
    expect(
      await screen.findByText(/1 more stays in the area: there is no room for it\./)
    ).toBeTruthy()
    expect(container.querySelector('.su-play-resolve')).toBeNull()
    // The Feed hears what was found and where it went, in a slot so the Game's log does too (r6 D3).
    stop()
    const line = heard.at(-1)
    expect(line).toMatchObject({ rolls: [], label: 'Area Salvage' })
    expect(line?.outcome).toMatch(/^\d+: 2 T2 Scrap to inventory, 1 left in the area$/)
    expect(line?.slot).toMatch(/^area-salvage:/)
  })

  test('with no area, or a picked-clean one, there is no roll', () => {
    const pilot = pilotFixture({ id: 'p1', name: 'Rook', callsign: 'Rook' })
    const { store } = stubStore(pilot)
    const { container, rerender } = render(
      <ActionsDeck
        mech={null}
        pilot={pilot}
        situation="onFoot"
        store={store}
        salvageArea={salvageArea(null)}
      />
    )
    clickActionByName(container, 'Area Salvage')
    expect(screen.getByText(/No area to salvage/)).toBeTruthy()
    // The roll stands as a Button, off, saying why: never a heading that looks pressable (r3 L4).
    const off = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Roll the die on Area Salvage'
    })
    expect(off.disabled).toBe(true)
    expect(off.title).toMatch(/No area to salvage/)
    expect(container.querySelector('.su-play-resolve .su-roll__stamp')).toBeNull()
    rerender(
      <ActionsDeck
        mech={null}
        pilot={pilot}
        situation="onFoot"
        store={store}
        salvageArea={salvageArea({ ...CAMP, supply: 0 })}
      />
    )
    expect(screen.getByText('This area is picked clean.')).toBeTruthy()
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Roll the die on Area Salvage' }).title
    ).toBe('This area is picked clean.')
  })
})
