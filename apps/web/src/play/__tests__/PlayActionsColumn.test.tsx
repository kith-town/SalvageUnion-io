/**
 * The Actions column outside Downtime (play.md §5), with the deck's and the
 * Resolve tab's tests ported to the one list: every action is a level-1 Compact
 * under On hand or Not on hand, the type filter and Find narrow it, Use opens
 * the resolve in the Compact itself (Activate, Roll, Push?, Apply), each step is
 * written to the seat's `resolving` (so a reload keeps it), and every roll is
 * recorded on Play's roll log (`playRolls.model`). The Reactor and Mount are rows too.
 *
 * The real ORM supplies the actions: a system with an EP cost, an `EP or AP`
 * module and a pilot ability with visible actions are picked from it.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { SeatResolving } from 'game-domain/schemas/seat'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { mechMaxHeat, pilotMaxAP, resolveChassisRef } from 'salvageunion-reference/rules'
import { mechFixture, pilotFixture, softLinkFixture } from '../../components/__tests__/fixtures'
import { installServerMocks, setQueryAnswers } from '../../components/__tests__/serverMock'
import { buildMechActions } from '../../lib/rules/actionList'
import { hasCurrencyChoice } from '../../lib/rules/actionPatches'
import { itemEconomy, resolveModule, resolveSystem } from '../../lib/rules/mechItems'
import { playTxn } from '../../replica/provenance'
import { ACTION_TYPE_ORDER } from '../playActions.model'
import type { PlayRoll } from '../playRolls.model'
import { NoticeStack } from '../TableNoticeStack'
import { useScreenNotices } from '../tableStripSlot.model'
import { narrowViewport } from './narrowViewport'
import type { Write } from './playActionsHarness'
import { stubStore } from './stubStore'

const serverMocks = await installServerMocks()
setQueryAnswers({ 'account.me': null })

const { hydrateStores } = await import('../../components/__tests__/hydrateStores')
const { Harness } = await import('./playActionsHarness')
const { useUnits } = await import('../../replica/units')
const { onPlayRoll } = await import('../playRolls.model')

let costedSystem = ''
let epApModule: { id: string; actionName: string } | null = null
let pilotAbility: { id: string; actionNames: string[] } | null = null

/** The pilot's assigned mech: on foot, the actions read it. */
const MECH_LINK = 'pac-mech-link'

beforeAll(async () => {
  await hydrateStores()
  await useUnits
    .getState()
    .adopt('softLink', softLinkFixture('mech-to-pilot', 'm1', 'p1', MECH_LINK))
  for (const sys of SalvageUnionReference.Systems.all()) {
    const resolved = resolveSystem(getEntitySlug(sys))
    if (resolved && itemEconomy(resolved).epCost > 0) {
      costedSystem = getEntitySlug(sys)
      break
    }
  }
  for (const mod of SalvageUnionReference.Modules.all()) {
    const resolved = resolveModule(getEntitySlug(mod))
    const acts = resolved ? (SalvageUnionReference.resolveActions(resolved) ?? []) : []
    const hit = acts.find(a => !a.hidden && hasCurrencyChoice(a) && a.activationCost === 1)
    if (hit) {
      epApModule = { id: getEntitySlug(mod), actionName: hit.name }
      break
    }
  }
  for (const ability of SalvageUnionReference.Abilities.all()) {
    const acts = (SalvageUnionReference.resolveActions(ability) ?? []).filter(
      a => !a.hidden && a.actionType !== 'DownTime'
    )
    if (acts.length > 0) {
      pilotAbility = { id: getEntitySlug(ability), actionNames: acts.map(a => a.name) }
      break
    }
  }
})

afterAll(async () => {
  await useUnits.getState().forget('softLink', MECH_LINK)
  serverMocks.restore()
})

/** The costed system's primary (EP-costed) action, and its cost. */
function primary(): { name: string; epCost: number } {
  const item = resolveSystem(costedSystem)
  if (!item) throw new Error(`unresolved system ${costedSystem}`)
  const actions = (SalvageUnionReference.resolveActions(item) ?? []).filter(a => !a.hidden)
  const p = actions.find(a => typeof a.activationCost === 'number') ?? actions[0]
  return {
    name: p?.name ?? '',
    epCost: typeof p?.activationCost === 'number' ? p.activationCost : 0
  }
}

/** The primary action's list key, as the mech's actions name it. */
function primaryKey(): string {
  const found = buildMechActions(makeMech()).find(a => a.name === primary().name)
  if (!found) throw new Error('no primary action')
  return found.key
}

function makeMech(overrides: Partial<Mech> = {}): Mech {
  return mechFixture({
    id: 'm1',
    name: 'Buzzard',
    chassisRef: 'unknown-chassis',
    systems: [costedSystem],
    currentEP: 6,
    currentHeat: 0,
    ...overrides
  })
}

function makePilot(overrides: Partial<Pilot> = {}): Pilot {
  return pilotFixture({
    id: 'p1',
    name: 'Bonesaw',
    abilities: pilotAbility ? [pilotAbility.id] : [],
    ...overrides
  })
}

async function click(element: Element) {
  await act(async () => {
    fireEvent.click(element)
  })
}

/** What is on hand: the actions' one list, then the Reactor and Mount. */
function onHand(): HTMLElement {
  const groups = document.querySelector<HTMLElement>('.su-play-timings')
  if (!groups) throw new Error('nothing on hand')
  return groups
}
/** The rows on hand, the controls' too. */
const onHandRows = () => [...onHand().querySelectorAll('li[data-action-key]')]
/**
 * The action named `name`: the `<li>` whose Use, Cancel or Done names it, or
 * the Moment it is lifted into while it resolves (ADR-068).
 */
function rowFor(name: string): HTMLElement {
  const button =
    screen.queryByRole('button', { name: `Use ${name}` }) ??
    screen.queryByRole('button', { name: `Done with ${name}` }) ??
    screen.getByRole('button', { name: `Cancel ${name}` })
  const li = button.closest<HTMLElement>('li, [data-play-moment]')
  if (!li) throw new Error(`no row for ${name}`)
  return li
}
/** The `<li>` of the row whose head opens with `name`, Use or none. */
function rowOf(name: string): HTMLElement {
  const row = [...document.querySelectorAll<HTMLElement>('li[data-action-key]')].find(li =>
    li.textContent?.startsWith(`${name} (`)
  )
  if (!row) throw new Error(`no row named ${name}`)
  return row
}
const use = (name: string) => screen.getByRole('button', { name: `Use ${name}` })

function renderBoarded(
  opts: { initialResolving?: SeatResolving | null; writes?: Write[]; mech?: Mech } = {}
) {
  const mech = opts.mech ?? makeMech()
  const pilot = makePilot()
  const { store, calls, metas } = stubStore(mech, pilot)
  const writes = opts.writes ?? []
  render(
    <Harness
      pilot={pilot}
      mech={mech}
      situation="boarded"
      store={store}
      writes={writes}
      initialResolving={opts.initialResolving ?? null}
    />
  )
  return { calls, metas, writes, mech, pilot }
}

describe('under the Scene’s conditions', () => {
  test('a clear Scene draws nothing over the Actions', () => {
    renderBoarded()
    expect(screen.queryByRole('list', { name: 'Scene conditions' })).toBeNull()
  })

  test('a Radiation Storm: its Mini says Heat ×2, and Push makes 4', () => {
    // A Mule's Heat Capacity is 6: room for the storm's Push.
    const mech = makeMech({ chassisRef: 'mule' })
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        store={store}
        writes={[]}
        scene={{ conditions: ['radiation-storm'], hours: 1 }}
      />
    )
    const scene = within(screen.getByRole('list', { name: 'Scene conditions' }))
    expect(scene.getByText('Radiation storm')).toBeTruthy()
    expect(scene.getByText('×2')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Push' }).getAttribute('title')).toBe(
      '+4 Heat, then the Heat Check'
    )
  })
})

describe('the Heat Check the rules call for (r6 A6)', () => {
  /** The table's strip, as the root draws what the screen puts on it. */
  function Strip() {
    return <NoticeStack notices={useScreenNotices()} fixed />
  }

  test('at its Heat Capacity the boarded Mech’s Heat Check is the strip’s line, its Roll right there', async () => {
    const probe = makeMech({ chassisRef: 'leviathan' })
    const cap = mechMaxHeat(probe, resolveChassisRef(probe.chassisRef))
    expect(cap).toBeGreaterThan(0)
    const mech = makeMech({ chassisRef: 'leviathan', currentHeat: cap })
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <>
        <Strip />
        <Harness pilot={pilot} mech={mech} situation="boarded" store={store} writes={[]} />
      </>
    )
    const due = `Heat ${cap}/${cap}: make a Heat Check`
    // Said on the table's strip and on the Reactor's own row.
    expect(screen.getAllByText(due)).toHaveLength(2)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the Heat Check' }))
    })
    const reactor = document.querySelector('[data-action-key="reactor"]') as HTMLElement
    expect(reactor.querySelector('[aria-live="polite"]')?.textContent).not.toBe('')
    cleanup()
    renderBoarded()
    expect(screen.queryByRole('button', { name: 'Roll the Heat Check' })).toBeNull()
  })

  test('the Heat Check owed is the Moment; set aside behind the list, the strip’s Roll brings it back rolled', async () => {
    const restore = narrowViewport()
    try {
      await owedHeatCheckOnAPhone()
    } finally {
      restore()
    }
  })

  test('with an action in hand on a phone, the strip’s Heat Check rolls on the list, shown, the action kept', async () => {
    const restore = narrowViewport()
    try {
      const probe = makeMech({ chassisRef: 'leviathan' })
      const cap = mechMaxHeat(probe, resolveChassisRef(probe.chassisRef))
      const mech = makeMech({ chassisRef: 'leviathan', currentHeat: cap })
      const pilot = makePilot()
      const { store } = stubStore(mech, pilot)
      render(
        <>
          <Strip />
          <Harness
            pilot={pilot}
            mech={mech}
            situation="boarded"
            store={store}
            writes={[]}
            initialResolving={{
              ref: primaryKey(),
              name: primary().name,
              activated: false,
              applied: false
            }}
          />
        </>
      )
      // The action holds the Moment; the owed check waits.
      expect(document.querySelector('[data-play-moment] [data-action-key="reactor"]')).toBeNull()
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Roll the Heat Check' }))
      })
      const reactor = document.querySelector<HTMLElement>(
        '.su-play-act-list [data-action-key="reactor"]'
      )
      expect(reactor?.closest('[hidden]')).toBeNull()
      expect(reactor?.querySelector('[aria-live="polite"]')?.textContent).not.toBe('')
      // The action is kept, a tap away.
      expect(screen.getByRole('button', { name: `Back to ${primary().name}` })).toBeTruthy()
    } finally {
      restore()
    }
  })

  async function owedHeatCheckOnAPhone() {
    const probe = makeMech({ chassisRef: 'leviathan' })
    const cap = mechMaxHeat(probe, resolveChassisRef(probe.chassisRef))
    const mech = makeMech({ chassisRef: 'leviathan', currentHeat: cap })
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <>
        <Strip />
        <Harness pilot={pilot} mech={mech} situation="boarded" store={store} writes={[]} />
      </>
    )
    const moment = () => document.querySelector<HTMLElement>('[data-play-moment]')
    // Owed, with nothing else in hand: the Reactor's row on the Moment, in heat red.
    expect(moment()?.querySelector('[data-action-key="reactor"]')).toBeTruthy()
    expect(within(moment() as HTMLElement).getByRole('button', { name: 'Not now' })).toBeTruthy()
    await act(async () => {
      fireEvent.click(within(moment() as HTMLElement).getByRole('button', { name: 'Back to List' }))
    })
    expect(moment()).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the Heat Check' }))
    })
    // Back on the Moment, rolled there: it stays until its Done.
    const reactor = moment()?.querySelector('[data-action-key="reactor"]') as HTMLElement
    expect(reactor.querySelector('[aria-live="polite"]')?.textContent).not.toBe('')
    await act(async () => {
      fireEvent.click(within(moment() as HTMLElement).getByRole('button', { name: 'Done' }))
    })
    expect(moment()).toBeNull()
  }
})

describe('the list', () => {
  test('Boarded: the mech’s and the pilot’s actions on hand, then the Reactor and Mount', () => {
    renderBoarded()
    const list = within(onHand())
    expect(list.getByRole('button', { name: `Use ${primary().name}` })).toBeTruthy()
    for (const name of pilotAbility?.actionNames ?? []) {
      expect(list.getByRole('button', { name: `Use ${name}` })).toBeTruthy()
    }
    expect(list.getByRole('button', { name: 'Vent · 1 hour' })).toBeTruthy()
    expect(list.getByRole('button', { name: 'Dismount' })).toBeTruthy()
  })

  test('on hand is one list, never grouped by action type; the Reactor and Mount close it', () => {
    renderBoarded()
    const headings = within(onHand())
      .getAllByRole('heading', { level: 3 })
      .map(h => h.textContent?.replace(/\d+$/, '') ?? '')
    expect(headings).toEqual(['Reactor and mount'])
    const rows = within(within(onHand()).getByRole('list', { name: 'Actions' })).getAllByRole(
      'listitem'
    )
    expect(rows.length).toBeGreaterThan(1)
  })

  test('the actions every pilot has are a closed group; Find opens it on what it found', async () => {
    renderBoarded()
    const group = () =>
      within(
        screen
          .getByRole('heading', { name: 'Actions every Pilot has' })
          .closest('section') as HTMLElement
      )
    expect(group().getByRole('button', { name: /^Expand/ })).toBeTruthy()
    // Mech Salvage rolls its table; the rest state their rule, with nothing to press.
    expect(document.querySelector('[aria-label="Use Mech Salvage"]')).toBeTruthy()
    expect(document.querySelector('[aria-label="Use Repair"]')).toBeNull()
    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Find an action' }), {
        target: { value: 'Patch Up' }
      })
    })
    expect(group().getByRole('button', { name: /^Collapse/ })).toBeTruthy()
    expect(group().getAllByRole('listitem')).toHaveLength(1)
  })

  test('of two copies of a System, only the one that is Damaged or Destroyed is locked', () => {
    for (const [condition, says] of [
      ['damaged', 'Damaged'],
      ['destroyed', 'Destroyed']
    ] as const) {
      renderBoarded({
        mech: makeMech({
          systems: [costedSystem, costedSystem],
          systemConditions: { [`${costedSystem}#2`]: condition }
        })
      })
      expect(screen.getAllByRole('button', { name: `Use ${primary().name}` })).toHaveLength(1)
      expect(screen.getAllByText(says).length).toBeGreaterThanOrEqual(1)
      cleanup()
    }
  })

  test('a Damaged System offers no Use and says Damaged, until it is repaired', () => {
    renderBoarded({ mech: makeMech({ systemConditions: { [costedSystem]: 'damaged' } }) })
    expect(screen.queryByRole('button', { name: `Use ${primary().name}` })).toBeNull()
    const row = document.querySelector(`[data-action-key="${primaryKey()}"]`) as HTMLElement
    expect(within(row).getByText('Damaged')).toBeTruthy()
  })

  test('each row says its own action type on its chip', () => {
    renderBoarded()
    const row = rowFor(primary().name)
    expect(row.closest('ul')?.getAttribute('aria-label')).toBe('Actions')
    const type =
      buildMechActions(makeMech()).find(a => a.name === primary().name)?.action.actionType ?? ''
    expect((ACTION_TYPE_ORDER as readonly string[]).includes(type)).toBe(true)
    expect(within(row).getByText(new RegExp(`^${type}`, 'i'))).toBeTruthy()
  })

  test('Boarded in a mech that is gone: no mech’s actions, never another mech’s', () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    // The seat names a mech no longer at hand; `mech` is another of the pilot's.
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        boardedMechId="m-gone"
        store={store}
        writes={[]}
      />
    )
    expect(screen.queryByRole('button', { name: `Use ${primary().name}` })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Vent · 1 hour' })).toBeNull()
  })

  test('on foot, a pilot linked to no mech lists no mech’s actions, never their first mech’s', async () => {
    const mech = makeMech()
    const pilot = makePilot({ id: 'p-unlinked' })
    const { store } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="onFoot" store={store} writes={[]} />)
    const toggle = screen.queryByRole('button', { name: 'Expand Not on hand' })
    if (toggle) await click(toggle)
    const keys = screen
      .queryAllByRole('listitem')
      .map(li => li.getAttribute('data-action-key') ?? '')
    expect(keys.some(key => key.startsWith('system:'))).toBe(false)
  })

  test('on foot with no Mech to board, the Mount offers Build a new Mech, for this pilot in this Campaign (r5 B17)', () => {
    const pilot = makePilot()
    const { store } = stubStore(makeMech(), pilot)
    render(
      <Harness pilot={pilot} mech={null} situation="onFoot" gameId="g1" store={store} writes={[]} />
    )
    const mount = document.querySelector('[data-action-key="mount"]') as HTMLElement
    expect(within(mount).getByText('No Mech to board')).toBeTruthy()
    expect(within(mount).getByRole('link', { name: 'Build a new Mech' }).getAttribute('href')).toBe(
      `/mechs/new?game=g1&pilot=${pilot.id}&back=play`
    )
  })

  test('on foot: the mech’s actions wait, collapsed, each saying it needs Boarded', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="onFoot" store={store} writes={[]} />)
    expect(screen.queryByRole('button', { name: `Use ${primary().name}` })).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Expand Not on hand' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await click(toggle)
    const away = within(screen.getByRole('list', { name: 'Not on hand' }))
    const row = away
      .getAllByRole('listitem')
      .find(li => li.getAttribute('data-action-key')?.startsWith('system:'))
    expect(row?.getAttribute('data-away')).toBe('true')
    expect(within(row as HTMLElement).getByText('needs Boarded')).toBeTruthy()
    // Not on hand carries no Use.
    expect(within(row as HTMLElement).queryByRole('button')).toBeNull()
    expect(away.getAllByText('needs Downtime').length).toBeGreaterThan(0)
  })

  test('the type filter and Find sit on the "Actions" heading line', () => {
    renderBoarded()
    const head = screen.getByRole('heading', { level: 2, name: 'Actions' }).parentElement
    expect(head?.classList.contains('su-play-act-head')).toBe(true)
    const line = within(head as HTMLElement)
    expect(line.getByRole('group', { name: 'Filter actions by type' })).toBeTruthy()
    expect(line.getByRole('textbox', { name: 'Find an action' })).toBeTruthy()
  })

  test('the type filter is pressed toggles, and narrows by action type', async () => {
    renderBoarded()
    const filter = within(screen.getByRole('group', { name: 'Filter actions by type' }))
    expect(filter.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
    const before = onHandRows().length
    await click(filter.getByRole('button', { name: 'Reaction' }))
    expect(filter.getByRole('button', { name: 'Reaction' }).getAttribute('aria-pressed')).toBe(
      'true'
    )
    const after = document.querySelector('.su-play-timings') ? onHandRows().length : 0
    expect(after).toBeLessThan(before)
    await click(filter.getByRole('button', { name: 'All' }))
    expect(onHandRows().length).toBe(before)
  })

  test('Find narrows to the matching action', async () => {
    renderBoarded()
    await act(async () => {
      fireEvent.change(screen.getByRole('textbox', { name: 'Find an action' }), {
        target: { value: primary().name }
      })
    })
    const names = within(onHand())
      .getAllByRole('button', { name: /^Use / })
      .map(b => b.getAttribute('aria-label'))
    expect(names).toEqual([`Use ${primary().name}`])
  })

  test('each action is a contentful Mini in the Mini grid, its text under its head', () => {
    renderBoarded()
    const list = rowFor(primary().name).closest('ul') as HTMLElement
    expect(list.classList.contains('su-mini-grid')).toBe(true)
    expect(list.hasAttribute('data-play-list')).toBe(true)
    const token = rowFor(primary().name).querySelector('[data-contentful]')
    expect(token?.querySelector('.su-entity-mini__body')?.textContent?.trim()).not.toBe('')
    // Use rides the head's chip group, at the chips' Mini Size (C8).
    const useButton = use(primary().name)
    expect(useButton.closest('[data-chip-group]')).not.toBeNull()
    expect(useButton.classList.contains('su-btn--mini')).toBe(true)
    // Every Use is rust (ruleset §1.4).
    expect(useButton.classList.contains('su-btn--primary')).toBe(true)
  })

  test('nesting: no titled box, Compact or Card head sits inside another', () => {
    renderBoarded()
    expect(document.querySelector('.su-entity-compact .su-entity-compact')).toBeNull()
  })
})

describe('companions and picks on the board (R65, R60)', () => {
  const TURRET = 'automated-weapon-turret'

  test('a companion’s actions are rows on the board, each naming the companion', () => {
    const mech = makeMech()
    const pilot = makePilot({
      partners: [
        {
          id: 'pt-rex',
          hostRef: 'mecha-companion',
          hostSchema: 'equipment',
          name: 'Rex',
          systems: [costedSystem],
          modules: []
        }
      ]
    } as unknown as Partial<Pilot>)
    const { store } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="boarded" store={store} writes={[]} />)
    const rows = [
      ...document.querySelectorAll<HTMLElement>('li[data-action-key^="partner:pt-rex:"]')
    ]
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(within(row).getByText('Rex')).toBeTruthy()
    // The mech's own copy of the same System is a row of its own, on the mech.
    const names = screen.getAllByRole('button', { name: `Use ${primary().name}` })
    expect(names.length).toBe(2)
    // A pilot's companion is reached on foot too.
    cleanup()
    render(<Harness pilot={pilot} mech={mech} situation="onFoot" store={store} writes={[]} />)
    expect(
      document.querySelector('.su-play-timings li[data-action-key^="partner:pt-rex:"]')
    ).not.toBeNull()
  })

  test('a companion’s action spends the companion’s own EP, on its host’s record', async () => {
    const mech = makeMech({ systems: [] })
    const pilot = makePilot({
      partners: [
        {
          id: 'pt-rex',
          hostRef: 'mecha-companion',
          hostSchema: 'equipment',
          name: 'Rex',
          systems: [costedSystem],
          modules: [],
          currentEP: 5
        }
      ]
    } as unknown as Partial<Pilot>)
    const { store, calls } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="onFoot" store={store} writes={[]} />)
    const row = document.querySelector<HTMLElement>('li[data-action-key^="partner:pt-rex:"]')
    if (!row) throw new Error('no companion row')
    await click(within(row).getByRole('button', { name: `Use ${primary().name}` }))
    const moment = document.querySelector<HTMLElement>('[data-play-moment]')
    if (!moment) throw new Error('no Moment')
    await click(within(moment).getByRole('button', { name: /^Activate/ }))
    // The pilot's record, the companion's EP: never the mech's, never the pilot's AP.
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('pilot')
    const patch = calls[0]?.patch as { partners?: { id: string; currentEP?: number }[] } | undefined
    const partners = patch?.partners
    expect(partners?.find(partner => partner.id === 'pt-rex')?.currentEP).toBe(
      Math.max(0, 5 - primary().epCost)
    )
  })

  test('a pick made on the sheet (mech.itemChoices) reads on the row, and its model’s action is a row', () => {
    const turret = resolveSystem(TURRET)
    const action = turret ? (SalvageUnionReference.resolveActions(turret) ?? [])[0] : undefined
    const choice = action?.choices?.find(c => c.source?.kind === 'systemVariant')
    const option = choice?.source?.kind === 'systemVariant' ? choice.source.options[0] : undefined
    if (!action || !choice || !option?.name) throw new Error('no Turret Model choice')
    const unpicked = renderBoarded({ mech: makeMech({ systems: [TURRET] }) })
    expect(unpicked.mech.itemChoices).toBeUndefined()
    for (const name of option.actions ?? []) {
      expect(screen.queryByRole('button', { name: `Use ${name}` })).toBeNull()
    }
    cleanup()
    renderBoarded({
      mech: makeMech({
        systems: [TURRET],
        itemChoices: { [TURRET]: { [choice.id]: [option.name] } }
      })
    })
    // The picked model's own actions follow the turret's row.
    for (const name of option.actions ?? []) {
      expect(screen.getByRole('button', { name: `Use ${name}` })).toBeTruthy()
    }
    // The turret's own row is Passive, so it never opens: it says what was chosen as it stands.
    const row = rowOf(action.name)
    expect(within(row).getByText(/^Passive/i)).toBeTruthy()
    expect(within(row).queryByRole('button', { name: /^Use / })).toBeNull()
    expect(row.querySelector('.su-play-act__picks')?.textContent).toContain(option.name)
  })
})

describe('Use: the resolve, in the Compact', () => {
  test('Use opens the Compact in place with Activate and Roll, and Cancel in its head', async () => {
    const { writes } = renderBoarded()
    await click(use(primary().name))
    const row = rowFor(primary().name)
    // Lifted out of the list onto the Moment (ADR-068).
    expect(row.matches('[data-play-moment]')).toBe(true)
    expect(within(row).getByRole('button', { name: /^Activate/ })).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Roll the die on Core Mechanic' })).toBeTruthy()
    expect(writes.filter(w => w.name === 'seat.setResolving')).toHaveLength(1)
    await click(within(row).getByRole('button', { name: `Cancel ${primary().name}` }))
    expect(writes.at(-1)).toEqual({ name: 'seat.clearResolving' })
    expect(document.querySelector('[data-play-moment]')).toBeNull()
  })

  test('a Down Mech’s actions are not offered: Down, and repair the way back (r6 A7)', () => {
    renderBoarded({ mech: makeMech({ currentSP: 0 }) })
    expect(screen.queryByRole('button', { name: `Use ${primary().name}` })).toBeNull()
    const row = document.querySelector(`[data-action-key="${primaryKey()}"]`) as HTMLElement
    expect(within(row).getByText('Down · needs repair')).toBeTruthy()
  })

  test('Activate writes the EP spend through the store', async () => {
    const { calls, metas } = renderBoarded()
    await click(use(primary().name))
    await click(screen.getByRole('button', { name: /^Activate/ }))
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('mech')
    expect(calls[0]?.patch.currentEP).toBe(Math.max(0, 6 - primary().epCost))
    // Play's own Change Log tag, naming the action that spent the points (r3 B4).
    expect(metas[0]).toEqual(playTxn(primary().name))
    expect(screen.getByRole('button', { name: 'Activated ✓' })).toBeTruthy()
  })

  test('Roll reads the Core Mechanic, shows the band, and reports the roll', async () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    try {
      renderBoarded()
      await click(use(primary().name))
      await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
      const row = rowFor(primary().name)
      expect(row.querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
      // The result is its marked row (R8), the band's own words.
      expect(row.querySelector('[aria-current="true"] .su-roll__label')?.textContent).toBe(
        'Success'
      )
      expect(heard).toHaveLength(1)
      expect(heard[0]).toMatchObject({
        tableName: 'Core Mechanic',
        rolls: [14],
        label: primary().name,
        outcome: 'Success'
      })
    } finally {
      stop()
    }
  })

  // r4 A3 (LG4-11): after Roll the focus sat on Push; after Apply it fell to the body.
  // r6 A5: a roll that writes nothing has no Apply; the row's Done takes the keyboard.
  test('keyboard: a roll puts the focus on Done, and Done hands it back to the row’s Use', async () => {
    renderBoarded()
    await click(use(primary().name))
    const roll = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Roll the die on Core Mechanic'
    })
    roll.focus()
    await click(roll)
    const done = screen.getByRole<HTMLButtonElement>('button', {
      name: `Done with ${primary().name}`
    })
    expect(document.activeElement).toBe(done)
    await click(done)
    expect(document.activeElement).toBe(use(primary().name))
  })

  test('a keyboard turn: Use goes on to Roll, R rolls, A finishes, "?" lists the keys (r6 A13)', async () => {
    renderBoarded()
    const useButton = use(primary().name)
    useButton.focus()
    await click(useButton)
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Roll the die on Core Mechanic')
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'r' })
    })
    expect(rowFor(primary().name).querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'a' })
    })
    expect(rowFor(primary().name).getAttribute('data-done')).toBe('true')
    await act(async () => {
      fireEvent.keyDown(document.body, { key: '?' })
    })
    expect(await screen.findByRole('dialog', { name: 'Keys' })).toBeTruthy()
  })

  test('a roll offers no Apply and pays the cost once, and Start over keeps it paid', async () => {
    const { calls } = renderBoarded()
    await click(use(primary().name))
    const apply = () => screen.queryByRole<HTMLButtonElement>('button', { name: 'Apply' })
    // A roll writes nothing to a unit: no Apply promises it, before or after.
    expect(apply()).toBeNull()
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    expect(apply()).toBeNull()
    // Start over clears the roll; what the first roll paid stays paid (r4 A1).
    await click(screen.getByRole('button', { name: 'Start over' }))
    expect(document.querySelector('.su-roll [aria-current="true"]')).toBeNull()
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    await click(screen.getByRole('button', { name: `Done with ${primary().name}` }))
    // A finished action closes itself and its row says Done (LG-12).
    const row = rowFor(primary().name)
    expect(row.getAttribute('data-open')).toBeNull()
    expect(row.getAttribute('data-done')).toBe('true')
    expect(calls).toHaveLength(1)
  })

  test('the roll and Apply are spoken by a live region mounted before the roll', async () => {
    renderBoarded()
    await click(use(primary().name))
    const live = rowFor(primary().name).querySelector('[aria-live="polite"]')
    expect(live?.textContent).toBe('')
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    expect(live?.textContent).toMatch(/^Rolled 14: \S/)
    await click(screen.getByRole('button', { name: `Done with ${primary().name}` }))
    // The resolve closed; the row's own status says what it came to (r6 A5).
    expect(within(rowFor(primary().name)).getByRole('status').textContent).toBe(
      'Rolled 14 · Success'
    )
  })

  test('every step is written to the seat: open, activate, roll, back', async () => {
    const { writes } = renderBoarded()
    await click(use(primary().name))
    await click(screen.getByRole('button', { name: /^Activate/ }))
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    // Activated and rolled, its close reads Done: it never undoes the spend.
    await click(screen.getByRole('button', { name: `Done with ${primary().name}` }))
    const steps = writes
      .filter(w => w.name.startsWith('seat.'))
      .map(w =>
        w.name === 'seat.clearResolving'
          ? 'clear'
          : (() => {
              const r = w.args as SeatResolving
              return r.roll ? `roll ${r.roll.roll}` : r.activated ? 'activated' : 'open'
            })()
      )
    expect(steps).toEqual(['open', 'activated', 'roll 14', 'clear'])
  })

  test('a reload mid-resolve keeps the roll: the seat reopens the Compact on it', () => {
    const p = primary()
    const key = primaryKey()
    renderBoarded({
      initialResolving: {
        ref: key,
        name: p.name,
        activated: true,
        applied: false,
        roll: { roll: 14, band: 'success' } as SeatResolving['roll']
      }
    })
    const row = rowFor(p.name)
    expect(row.matches('[data-play-moment]')).toBe(true)
    expect(row.querySelector('.su-roll__tag')?.textContent).toBe('Rolled 14')
    expect(within(row).getByRole('button', { name: 'Activated ✓' })).toBeTruthy()
  })

  test('a Use only opened, whose action Downtime puts off hand, closes by itself', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    const writes: Write[] = []
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="downtime"
        store={store}
        writes={writes}
        downtime={{ stepIndex: 0 }}
        initialResolving={{
          ref: primaryKey(),
          name: primary().name,
          activated: false,
          applied: false
        }}
      />
    )
    // Nothing was rolled or spent, so there is nothing to say and no Clear to press.
    await waitFor(() => expect(writes.at(-1)).toEqual({ name: 'seat.clearResolving' }))
    expect(screen.queryByText(`${primary().name} is not on hand now.`)).toBeNull()
  })

  test('resolving an action Downtime puts off hand, once spent: a note, and a way to let it go', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    const writes: Write[] = []
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="downtime"
        store={store}
        writes={writes}
        downtime={{ stepIndex: 0 }}
        initialResolving={{
          ref: primaryKey(),
          name: primary().name,
          activated: true,
          applied: false
        }}
      />
    )
    expect(screen.getByText(`${primary().name} is not on hand now.`)).toBeTruthy()
    await click(screen.getByRole('button', { name: 'Clear' }))
    expect(writes.at(-1)).toEqual({ name: 'seat.clearResolving' })
  })

  test('a seat naming an action the list no longer has says so, and can let it go', async () => {
    const { writes } = renderBoarded({
      initialResolving: {
        ref: 'system:gone:0',
        name: 'Old Laser',
        activated: false,
        applied: false
      }
    })
    expect(screen.getByText(/Old Laser is no longer in this deck/)).toBeTruthy()
    await click(screen.getByRole('button', { name: 'Clear' }))
    expect(writes.at(-1)).toEqual({ name: 'seat.clearResolving' })
  })

  test('at Heat 17/18 Push is refused, says why, and writes nothing', async () => {
    const mech = makeMech({ currentHeat: 17 })
    const cap = mechMaxHeat(mech, resolveChassisRef(mech.chassisRef))
    const { calls } = renderBoarded({ mech: { ...mech, currentHeat: cap - 1 } })
    await click(use(primary().name))
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    // No Push on the stamp: it stays Roll the Die.
    expect(screen.queryByRole('button', { name: 'Push on Core Mechanic' })).toBeNull()
    expect(screen.getAllByText(/No Push at Heat/).length).toBeGreaterThan(0)
    // The roll paid the action's own cost; the refused Push wrote no Heat.
    expect(calls.filter(c => 'currentHeat' in c.patch && c.patch.currentHeat === cap + 1)).toEqual(
      []
    )
  })

  test('EP or AP: choosing AP spends the pilot’s AP, from a full pool when never stored', async () => {
    const mod = epApModule as { id: string; actionName: string }
    expect(mod).toBeTruthy()
    const mech = makeMech({ systems: [], modules: [mod.id] })
    const pilot = makePilot({ currentAP: undefined })
    const { store, calls } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="boarded" store={store} writes={[]} />)
    await click(use(mod.actionName))
    await click(screen.getByRole('radio', { name: /AP$/ }))
    await click(screen.getByRole('button', { name: /^Activate/ }))
    expect(calls).toHaveLength(1)
    expect(calls[0]?.type).toBe('pilot')
    expect(calls[0]?.patch.currentAP).toBe(pilotMaxAP(pilot) - 1)
  })

  test('offline, Use is off', () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        store={store}
        writes={[]}
        canWrite={false}
      />
    )
    expect(use(primary().name).hasAttribute('disabled')).toBe(true)
  })
})

describe('the Reactor and Mount rows', () => {
  /** A chassis with a Heat Capacity: the fixture's unknown chassis has none, so it never Pushes. */
  const REACTOR_CHASSIS = 'mule'

  test('Vent writes the Vent patch; a Heat Check is reported', async () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    try {
      const { calls } = renderBoarded()
      await click(screen.getByRole('button', { name: 'Vent · 1 hour' }))
      expect(calls.at(-1)?.patch).toEqual({ currentHeat: 0, conditions: ['Vulnerable'] })
      await click(screen.getByRole('button', { name: 'Heat check on Reactor Overload' }))
      expect(heard.at(-1)).toMatchObject({ tableName: 'Reactor Overload', label: 'Heat Check' })
      expect(screen.getByText(/^Heat Check 14/)).toBeTruthy()
    } finally {
      stop()
    }
  })

  test('Push pressed makes the stamp a Push: +2 Heat, then the Heat Check, on the log', async () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    try {
      const { calls } = renderBoarded({ mech: makeMech({ chassisRef: REACTOR_CHASSIS }) })
      await click(screen.getByRole('button', { name: 'Push' }))
      await click(screen.getByRole('button', { name: 'Push on Reactor Overload' }))
      expect(heard.at(-1)).toMatchObject({ tableName: 'Reactor Overload', label: 'Push' })
      expect(calls.at(-1)?.patch.currentHeat).toBe(2)
      // One Push: the stamp is the Heat Check again.
      expect(screen.getByRole('button', { name: 'Heat check on Reactor Overload' })).toBeTruthy()
    } finally {
      stop()
    }
  })

  test('a Push past the Heat Capacity is refused before the roll, and says why', async () => {
    const mech = makeMech({ chassisRef: REACTOR_CHASSIS })
    const cap = mechMaxHeat(mech, resolveChassisRef(mech.chassisRef))
    const { calls } = renderBoarded({ mech: { ...mech, currentHeat: cap - 1 } })
    await click(screen.getByRole('button', { name: 'Push' }))
    expect(screen.getByText(new RegExp(`^No Push at Heat ${cap - 1}/${cap}`))).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Push on Reactor Overload' })).toBeNull()
    expect(calls).toHaveLength(0)
  })

  test('Shut down and Power back on toggle the Shutdown condition', async () => {
    const { calls } = renderBoarded()
    await click(screen.getByRole('button', { name: 'Shut down' }))
    // A shut down Mech is Vulnerable (Core Book p.235).
    expect(calls.at(-1)?.patch).toEqual({ conditions: ['Shutdown', 'Vulnerable'] })
    cleanup()
    // Back on, the Vulnerable the shutdown brought goes with it (r7 B2).
    const down = renderBoarded({
      mech: makeMech({ conditions: ['Prone', 'Shutdown', 'Vulnerable'] })
    })
    await click(screen.getByRole('button', { name: 'Power back on' }))
    expect(down.calls.at(-1)?.patch).toEqual({ conditions: ['Prone'] })
  })

  test('at 0 SP or Shut down, the way out still works: an Escape keeps its Use', () => {
    for (const over of [{ currentSP: 0 }, { conditions: ['Shutdown'] }]) {
      renderBoarded({ mech: makeMech({ systems: ['escape-hatch', costedSystem], ...over }) })
      expect(screen.getByRole('button', { name: 'Use Escape Hatch' })).toHaveProperty(
        'disabled',
        false
      )
      cleanup()
    }
  })

  test("Shut down, the Mech's own actions say so on their Use (r7 B2)", () => {
    renderBoarded({ mech: makeMech({ conditions: ['Shutdown'] }) })
    const uses = screen.getAllByRole('button', { name: /^Use .*: Shut down$/ })
    expect(uses.length).toBeGreaterThan(0)
    for (const use of uses) {
      expect((use as HTMLButtonElement).disabled).toBe(true)
      expect(use.textContent).toBe('Shut down')
    }
  })

  test('a Meltdown destroys the mech only on its own confirm (ADR-007)', async () => {
    const mech = makeMech({ chassisRef: REACTOR_CHASSIS, currentHeat: 6 })
    const pilot = makePilot()
    const { store, calls } = stubStore(mech, pilot)
    // Every die a 1: the check overloads, and the overload is a Meltdown.
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        store={store}
        writes={[]}
        rollFor={async () => () => 1}
      />
    )
    await click(screen.getByRole('button', { name: 'Heat check on Reactor Overload' }))
    expect(calls.some(c => JSON.stringify(c.patch).includes('Destroyed'))).toBe(false)
    await click(screen.getByRole('button', { name: /^Confirm Meltdown/ }))
    expect(calls.at(-1)?.patch.conditions).toContain('Destroyed')
    expect(screen.queryByRole('button', { name: /^Confirm Meltdown/ })).toBeNull()
  })

  test('Boarded: Dismount climbs out; Eject waits for its confirm', async () => {
    const { writes } = renderBoarded()
    await click(screen.getByRole('button', { name: 'Eject' }))
    expect(writes.some(w => w.name === 'seat.eject')).toBe(false)
    const dialog = within(screen.getByRole('alertdialog'))
    await click(dialog.getByRole('button', { name: 'Eject' }))
    expect(writes.some(w => w.name === 'seat.eject')).toBe(true)
    await click(screen.getByRole('button', { name: 'Dismount' }))
    expect(writes.some(w => w.name === 'setOnFoot')).toBe(true)
  })

  test('on foot: Board names the pilot’s mech and boards it', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    const writes: Write[] = []
    render(<Harness pilot={pilot} mech={mech} situation="onFoot" store={store} writes={writes} />)
    await click(screen.getByRole('button', { name: 'Board Buzzard' }))
    expect(writes).toContainEqual({ name: 'board', args: 'm1' })
    // Boarded now: the mech's actions are on hand.
    expect(use(primary().name)).toBeTruthy()
  })
})

/** ADR-068 §3: Again heads the list; with no beat of your own, the table's is the Moment. */
describe('Again and the Table’s Moment (ADR-068)', () => {
  const judge = { linkId: 'p2', name: 'Judge', boarded: true }
  const mortar = (over: Partial<SeatResolving> = {}): SeatResolving => ({
    ref: 'judge-mortar',
    name: 'Mini Mortar',
    activated: true,
    roll: { roll: 14, band: 'success' },
    applied: false,
    ...over
  })

  test('the action last finished heads the list as Again, lifted out of its type', async () => {
    const mech = makeMech()
    // A pilot of its own: Again outlives the column for the page's life.
    const pilot = makePilot({ id: 'p-again' })
    const { store } = stubStore(mech, pilot)
    render(<Harness pilot={pilot} mech={mech} situation="boarded" store={store} writes={[]} />)
    expect(screen.queryByRole('heading', { name: /^Again/ })).toBeNull()
    await click(use(primary().name))
    await click(screen.getByRole('button', { name: 'Roll the die on Core Mechanic' }))
    await click(screen.getByRole('button', { name: `Done with ${primary().name}` }))
    const first = onHand().querySelector('section')
    expect(first?.querySelector('h2, h3')?.textContent).toMatch(/^Again/)
    expect(
      within(first as HTMLElement).getByRole('button', { name: `Use ${primary().name}` })
    ).toBeTruthy()
    // Once only: its type's group no longer lists it.
    expect(screen.getAllByRole('button', { name: `Use ${primary().name}` })).toHaveLength(1)
  })

  test('a crewmate’s beat, from its Activate, is the Moment, read-only, until yours opens', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        gameId="g1"
        store={store}
        writes={[]}
        table={{ seats: [{ pilotId: 'p2', resolving: mortar() }], pilots: [judge] }}
      />
    )
    const shared = document.querySelector<HTMLElement>('[data-table-moment]')
    expect(shared?.textContent).toContain('Mini Mortar')
    expect(shared?.textContent).toContain('Judge')
    expect(shared?.textContent).toContain('14 · Success')
    const steps = [...(shared?.querySelectorAll('.su-play-moment__track > li') ?? [])]
    expect(steps.map(li => [li.textContent, li.getAttribute('data-state')])).toEqual([
      ['Activate', 'done'],
      ['Roll', 'done'],
      ['Apply', 'on']
    ])
    // Nothing on it to press, and Play's keys never look in it.
    expect(shared?.querySelector('button')).toBeNull()
    expect(document.querySelector('[data-play-moment]')).toBeNull()
    // Your own beat takes the Moment back.
    await click(use(primary().name))
    expect(document.querySelector('[data-table-moment]')).toBeNull()
  })

  test('from `xl`, a beat on the Moment and the list share one split; Ready has none', async () => {
    const restore = narrowViewport(1440)
    try {
      renderBoarded()
      expect(document.querySelector('.su-play-moment-split')).toBeNull()
      await click(use(primary().name))
      const split = document.querySelector('.su-play-moment-split')
      // The list first, as it is read: the Moment is at its right.
      expect(split?.querySelector(':scope > .su-play-act-list ~ [data-play-moment]')).toBeTruthy()
    } finally {
      restore()
    }
  })

  test('between `lg` and `xl` the Moment stands over the list, and is read first', async () => {
    const restore = narrowViewport(1024)
    try {
      renderBoarded()
      await click(use(primary().name))
      expect(document.querySelector('.su-play-moment-split')).toBeNull()
      expect(document.querySelector('[data-play-moment] ~ .su-play-act-list')).toBeTruthy()
    } finally {
      restore()
    }
  })

  test('what the Mediator put on the table heads Ready, over a crewmate’s beat (§4)', async () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    const npc = { kind: 'npc', name: 'Raider 2', refSchema: 'npcs' } as const
    const { rerender } = render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        gameId="g1"
        store={store}
        writes={[]}
        scene={{ conditions: [], hours: 0, onTable: npc }}
        table={{ seats: [{ pilotId: 'p2', resolving: mortar() }], pilots: [judge] }}
      />
    )
    const spot = () => document.querySelector<HTMLElement>('[data-table-moment]')
    expect(spot()?.textContent).toContain('Raider 2')
    expect(spot()?.textContent).toContain('NPC')
    expect(spot()?.textContent).not.toContain('Mini Mortar')
    rerender(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        gameId="g1"
        store={store}
        writes={[]}
        scene={{ conditions: [], hours: 0, onTable: { kind: 'table', name: 'Core Mechanic' } }}
      />
    )
    expect(spot()?.textContent).toContain('Core Mechanic')
    expect(spot()?.textContent).toContain('Nailed it')
    // Read-only: its roll stands off, saying why, and your own beat takes the Moment back.
    expect(spot()?.querySelector('button:not([disabled])')).toBeNull()
    await click(use(primary().name))
    expect(spot()).toBeNull()
  })

  test('a crewmate only opening an action, or done with it, shares nothing', () => {
    const mech = makeMech()
    const pilot = makePilot()
    const { store } = stubStore(mech, pilot)
    render(
      <Harness
        pilot={pilot}
        mech={mech}
        situation="boarded"
        gameId="g1"
        store={store}
        writes={[]}
        table={{
          seats: [
            { pilotId: 'p2', resolving: mortar({ activated: false, roll: undefined }) },
            { pilotId: 'p3', resolving: mortar({ applied: true }) }
          ],
          pilots: [judge, { linkId: 'p3', name: 'Pickle', boarded: false }]
        }}
      />
    )
    expect(document.querySelector('[data-table-moment]')).toBeNull()
  })
})
