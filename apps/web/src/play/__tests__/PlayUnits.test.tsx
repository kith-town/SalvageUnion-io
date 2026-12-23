/**
 * The unit boxes' write path (play.md §4): on a live unit each − / + (and
 * the gauge's own slider) is one `entityStore.update` with the patch the
 * sheet writes for that vital, tagged as Play's transaction; a reference
 * unit offers no control that writes at all.
 *
 * The boxes take an injected store (`makeEntityStoreMock`), which records
 * every update. Which unit is live is the column's, in
 * `PlayUnitsColumn.test.tsx`.
 */

import { beforeAll, describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { crawlerFixture, mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import { hydrateStores } from '../../components/__tests__/hydrateStores'
import { makeEntityStoreMock } from '../../components/__tests__/mockEntityStore'
import { ToasterMount } from '../../components/index'
import { PLAY_TXN, PLAY_UNDO } from '../../replica/provenance'
import type { ChangeMeta, EntityType } from '../../replica/units'
import { PlayCrawlerUnit, PlayHangarMech, PlayMechUnit, PlayPilotUnit } from '../PlayUnits'
import { clearPlayRolls, recordPlayRoll } from '../playRolls.model'

type Update = { type: EntityType; id: string; patch: Record<string, unknown>; meta?: ChangeMeta }

function recordingStore() {
  const updates: Update[] = []
  const store = makeEntityStoreMock({
    update: async (type, id, patch, meta) => {
      updates.push({ type, id, patch: patch as Record<string, unknown>, meta })
      return null
    }
  })
  return { store, updates }
}

beforeAll(async () => {
  await hydrateStores()
})

const pilot = pilotFixture({ id: 'w-pilot', name: 'Bonesaw', currentHP: 7, currentAP: 3 })
const mech = mechFixture({
  id: 'w-mech',
  name: 'Buzzard',
  chassisRef: 'mule',
  currentSP: 5,
  currentEP: 2,
  currentHeat: 3
})

describe('a live pilot', () => {
  test('− / + on HP and AP write currentHP / currentAP, as the sheet does', () => {
    const { store, updates } = recordingStore()
    render(<PlayPilotUnit pilot={pilot} crawler={null} live store={store} />)
    fireEvent.click(screen.getByRole('button', { name: 'Decrease HP' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase AP' }))
    expect(updates).toEqual([
      { type: 'pilot', id: 'w-pilot', patch: { currentHP: 6 }, meta: PLAY_TXN },
      { type: 'pilot', id: 'w-pilot', patch: { currentAP: 4 }, meta: PLAY_TXN }
    ])
  })

  // r2 C6: the phone's pinned strip said "HP 10 → 8 · Undo"; the desktop box said nothing.
  // r3 B2: each change has its own Undo; a second press replaces the line.
  test('a change says itself with Undo, and Undo takes back the last change alone', async () => {
    const { store, updates } = recordingStore()
    render(
      <>
        <ToasterMount />
        <PlayPilotUnit pilot={pilot} crawler={null} live store={store} />
      </>
    )
    const minus = screen.getByRole('button', { name: 'Decrease HP' })
    fireEvent.click(minus)
    fireEvent.click(minus)
    const undo = await screen.findByRole('button', { name: 'Undo' })
    const line = undo.closest('[part="toast"]')?.textContent ?? ''
    expect(line).toContain('HP 6')
    expect(line).toContain('5')
    fireEvent.click(undo)
    expect(updates.map(u => u.patch)).toEqual([
      { currentHP: 6 },
      { currentHP: 5 },
      { currentHP: 6 }
    ])
    // The write Undo makes says it is one, so the table's line is marked.
    expect(updates.at(-1)?.meta).toEqual(PLAY_UNDO)
  })

  // The sheet audit: the three re-rolls were nowhere in Play, where the dice are.
  test('Motto, Keepsake and Background are marked used here, a blank one not listed', async () => {
    const { store, updates } = recordingStore()
    const named = {
      ...pilot,
      motto: 'Never late',
      keepsake: 'A bent spoon',
      background: '',
      usedToggles: { keepsake: true }
    }
    render(<PlayPilotUnit pilot={named} crawler={null} live store={store} />)
    const traits = await screen.findByRole('list', { name: 'Once per Downtime re-rolls' })
    expect(traits.textContent).toContain('Ally re-rolls')
    expect(traits.textContent).not.toContain('Background')
    fireEvent.click(screen.getByRole('button', { name: /motto/i }))
    expect(updates).toEqual([
      {
        type: 'pilot',
        id: 'w-pilot',
        patch: { usedToggles: { keepsake: true, motto: true } },
        meta: PLAY_TXN
      }
    ])
  })

  // LG-03: the gauge shows what the server last answered, so three presses
  // before the first answer each read "one off 7"; all three must apply.
  test('quick presses each step from where the vital is heading', async () => {
    const { store, updates } = recordingStore()
    render(<PlayPilotUnit pilot={pilot} crawler={null} live store={store} />)
    const minus = screen.getByRole('button', { name: 'Decrease HP' })
    fireEvent.click(minus)
    fireEvent.click(minus)
    fireEvent.click(minus)
    expect(updates.map(u => u.patch)).toEqual([
      { currentHP: 6 },
      { currentHP: 5 },
      { currentHP: 4 }
    ])
    // Once they have landed, a press steps from what is shown again.
    await Promise.resolve()
    await Promise.resolve()
    fireEvent.click(minus)
    expect(updates.at(-1)?.patch).toEqual({ currentHP: 6 })
  })

  test('quick presses stop at the maximum and at zero', () => {
    const { store, updates } = recordingStore()
    render(<PlayPilotUnit pilot={{ ...pilot, currentAP: 1 }} crawler={null} live store={store} />)
    const minus = screen.getByRole('button', { name: 'Decrease AP' })
    fireEvent.click(minus)
    fireEvent.click(minus)
    expect(updates.map(u => u.patch)).toEqual([{ currentAP: 0 }, { currentAP: 0 }])
  })

  // In Play ← / → move between a vital's controls (r3 J4): ↑ / ↓ set the slider.
  test('the gauge is a slider too: an arrow key is the same write', () => {
    const { store, updates } = recordingStore()
    render(<PlayPilotUnit pilot={pilot} crawler={null} live store={store} />)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'HP' }), { key: 'ArrowUp' })
    expect(updates.map(u => u.patch)).toEqual([{ currentHP: 8 }])
  })

  test('its class, TP and injuries are chips', () => {
    const { store } = recordingStore()
    render(
      <PlayPilotUnit
        pilot={{
          ...pilot,
          trainingPoints: 2,
          injuries: [{ severity: 'minor', note: 'cracked rib' }]
        }}
        crawler={null}
        live
        store={store}
      />
    )
    expect(screen.getByText('TP')).toBeTruthy()
    expect(screen.getByText('2')).toBeTruthy()
    expect(screen.getByText('Minor Injury: cracked rib')).toBeTruthy()
    expect(screen.queryByText('No injuries')).toBeNull()
  })
})

describe('a boarded mech', () => {
  test('SP, EP and Heat write currentSP, currentEP and currentHeat', () => {
    const { store, updates } = recordingStore()
    render(<PlayMechUnit mech={mech} place="boarded" live range="Close" store={store} />)
    fireEvent.click(screen.getByRole('button', { name: 'Increase SP' }))
    fireEvent.click(screen.getByRole('button', { name: 'Decrease EP' }))
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Heat' }))
    expect(updates).toEqual([
      { type: 'mech', id: 'w-mech', patch: { currentSP: 6 }, meta: PLAY_TXN },
      { type: 'mech', id: 'w-mech', patch: { currentEP: 1 }, meta: PLAY_TXN },
      { type: 'mech', id: 'w-mech', patch: { currentHeat: 2 }, meta: PLAY_TXN }
    ])
  })

  test('+ stops at the max and − at 0', () => {
    const { store } = recordingStore()
    render(
      <PlayMechUnit
        mech={{ ...mech, currentSP: 12, currentHeat: 0 }}
        place="boarded"
        live
        store={store}
      />
    )
    expect(screen.getByRole('button', { name: 'Increase SP' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Decrease Heat' }).hasAttribute('disabled')).toBe(
      true
    )
  })
})

describe('Shut down on the unit card (r7 B2)', () => {
  test('Shut down and Vulnerable are chips, and Power back on clears both', async () => {
    const { store, updates } = recordingStore()
    await act(async () => {
      render(
        <PlayMechUnit
          mech={{ ...mech, conditions: ['Shutdown', 'Vulnerable'] }}
          place="boarded"
          live
          store={store}
        />
      )
    })
    expect(await screen.findByText('Shut down')).toBeTruthy()
    expect(screen.getByText('Vulnerable')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Power Buzzard back on' }))
    expect(updates).toEqual([
      { type: 'mech', id: 'w-mech', patch: { conditions: [] }, meta: PLAY_TXN }
    ])
  })

  test('running, there are no such chips; read-only, no Power back on', async () => {
    const { store } = recordingStore()
    const { unmount } = render(<PlayMechUnit mech={mech} place="boarded" live store={store} />)
    expect(screen.queryByText('Shut down')).toBeNull()
    unmount()
    await act(async () => {
      render(
        <PlayMechUnit
          mech={{ ...mech, conditions: ['Shutdown'] }}
          place="boarded"
          live={false}
          store={store}
        />
      )
    })
    expect(await screen.findByText('Shut down')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Power Buzzard back on' })).toBeNull()
  })
})

describe('a Critical Injury, offered to the sheet (r7 B6)', () => {
  const injure = (die: number) =>
    act(async () => {
      recordPlayRoll({ tableName: 'Critical Injury', rolls: [die], label: 'Critical Injury' })
    })

  test('a Minor Injury roll offers Apply, which writes the injury once', async () => {
    clearPlayRolls()
    const { store, updates } = recordingStore()
    render(<PlayPilotUnit pilot={pilot} crawler={null} live store={store} />)
    expect(screen.queryByRole('button', { name: /^Apply / })).toBeNull()
    await injure(8)
    fireEvent.click(await screen.findByRole('button', { name: 'Apply Minor Injury to Bonesaw' }))
    expect(updates).toEqual([
      {
        type: 'pilot',
        id: 'w-pilot',
        patch: { injuries: [{ severity: 'minor', note: '' }] },
        meta: PLAY_TXN
      }
    ])
    // Applied: it is not offered again.
    expect(screen.queryByRole('button', { name: /^Apply / })).toBeNull()
    act(() => clearPlayRolls())
  })

  test('Undo after the injury was healed on the sheet never heals an older one', async () => {
    clearPlayRolls()
    const older = { severity: 'minor' as const, note: '' }
    let held = { ...pilot, injuries: [older] }
    const { store } = recordingStore()
    const live = {
      ...store,
      getState: () => ({
        ...store.getState(),
        get: () => held,
        update: async (_type: string, _id: string, patch: Partial<typeof held>) => {
          held = { ...held, ...patch }
          return held
        }
      })
    } as unknown as typeof store
    render(
      <>
        <ToasterMount />
        <PlayPilotUnit pilot={held} crawler={null} live store={live} />
      </>
    )
    await injure(8)
    fireEvent.click(await screen.findByRole('button', { name: 'Apply Minor Injury to Bonesaw' }))
    const undo = await screen.findByRole('button', { name: 'Undo' })
    expect(held.injuries).toEqual([older, older])
    held = { ...held, injuries: [older] }
    await act(async () => {
      fireEvent.click(undo)
    })
    expect(held.injuries).toEqual([older])
    act(() => clearPlayRolls())
  })

  test('a Major Injury reads Major; Unconscious, and a read-only pilot, offer nothing', async () => {
    clearPlayRolls()
    const { store } = recordingStore()
    const { unmount } = render(<PlayPilotUnit pilot={pilot} crawler={null} live store={store} />)
    await injure(3)
    expect(
      await screen.findByRole('button', { name: 'Apply Major Injury to Bonesaw' })
    ).toBeTruthy()
    await injure(15)
    expect(screen.queryByRole('button', { name: /^Apply / })).toBeNull()
    unmount()
    await injure(3)
    render(<PlayPilotUnit pilot={pilot} crawler={null} live={false} store={store} />)
    expect(screen.queryByRole('button', { name: /^Apply / })).toBeNull()
    act(() => clearPlayRolls())
  })
})

describe('activated effects (ADR-029 §4)', () => {
  const magnetised = { ...mech, modules: ['hull-magnetiser'] }
  const effect = () => screen.getByRole('button', { name: /hull magnetiser/i })

  test('boarded and live, each effect is a toggle that switches it on the seat', () => {
    const toggled: string[] = []
    render(
      <PlayMechUnit
        mech={magnetised}
        place="boarded"
        live
        onToggleEffect={ref => toggled.push(ref)}
      />
    )
    expect(screen.getByRole('group', { name: 'Effects of Buzzard' })).toBeTruthy()
    expect(effect().getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(effect())
    expect(toggled).toEqual(['hull-magnetiser'])
  })

  test('each effect says what it does, its cost and its rule (r6 A11)', () => {
    render(
      <PlayMechUnit
        mech={magnetised}
        place="boarded"
        live
        pilotAbilities={['squeeze-it-in']}
        activeEffects={['squeeze-it-in']}
        onToggleEffect={() => undefined}
      />
    )
    const line = [...document.querySelectorAll('p, span, div')].find(n =>
      n.textContent?.startsWith('Squeeze it in: +4 Cargo Capacity · 1 AP. When activated')
    )
    expect(line).toBeTruthy()
  })

  test('a Pilot ability is an Effect only once used: unused, it stays the Pilot’s action (r8 A8)', () => {
    render(
      <PlayMechUnit
        mech={magnetised}
        place="boarded"
        live
        pilotAbilities={['squeeze-it-in']}
        onToggleEffect={() => undefined}
      />
    )
    expect(screen.queryByRole('button', { name: /Squeeze it in/ })).toBeNull()
    expect(effect()).toBeTruthy()
  })

  test('an effect the seat has on reads pressed', () => {
    render(
      <PlayMechUnit
        mech={magnetised}
        place="boarded"
        live
        activeEffects={['hull-magnetiser']}
        onToggleEffect={() => undefined}
      />
    )
    expect(effect().getAttribute('aria-pressed')).toBe('true')
  })

  test('read only, the toggles show but cannot be pressed', () => {
    render(<PlayMechUnit mech={magnetised} place="boarded" live={false} />)
    expect(effect().hasAttribute('disabled')).toBe(true)
  })

  test('a parked mech has no effects to switch', () => {
    render(<PlayMechUnit mech={magnetised} place="parked" live={false} onBoard={() => undefined} />)
    expect(screen.queryByRole('group', { name: 'Effects of Buzzard' })).toBeNull()
  })
})

describe('a reference unit cannot be edited', () => {
  test('a parked mech: read-outs only, and Board is its one control', () => {
    const { store, updates } = recordingStore()
    const boards: string[] = []
    render(
      <PlayMechUnit
        mech={mech}
        place="parked"
        live={false}
        onBoard={() => boards.push(mech.id)}
        store={store}
      />
    )
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.getByRole('img', { name: 'SP 5 of 12' })).toBeTruthy()
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Board'])
    fireEvent.click(screen.getByRole('button', { name: 'Board Buzzard' }))
    expect(boards).toEqual(['w-mech'])
    expect(updates).toEqual([])
  })

  test('a mech that cannot be boarded from here: Board is there, and off', () => {
    const { store } = recordingStore()
    render(<PlayMechUnit mech={mech} place="parked" live={false} onBoard={null} store={store} />)
    expect(screen.getByRole('button', { name: 'Board Buzzard' }).hasAttribute('disabled')).toBe(
      true
    )
  })

  test('a read-only pilot and crawler offer nothing that writes', () => {
    const { store, updates } = recordingStore()
    render(
      <>
        <PlayPilotUnit pilot={pilot} crawler={null} live={false} store={store} />
        <PlayCrawlerUnit
          crawler={crawlerFixture({ id: 'w-crawler', name: 'Tenacity', currentSP: 10 })}
          live={false}
          downtime={false}
          store={store}
        />
      </>
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.getByText('Read only')).toBeTruthy()
    expect(updates).toEqual([])
  })
})

describe('a live crawler', () => {
  test('− / + on SP write currentSP', () => {
    const { store, updates } = recordingStore()
    render(
      <PlayCrawlerUnit
        crawler={crawlerFixture({ id: 'w-crawler', name: 'Tenacity', currentSP: 10 })}
        live
        downtime
        store={store}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Decrease SP' }))
    expect(updates).toEqual([
      { type: 'crawler', id: 'w-crawler', patch: { currentSP: 9 }, meta: PLAY_TXN }
    ])
  })
})

describe('the Downtime restore preview', () => {
  test('each vital the step changes reads "→ N" (ArrowRight, K11) after its gauge, still showing now', () => {
    const { store } = recordingStore()
    render(
      <PlayMechUnit
        mech={mech}
        place="downtime"
        live={false}
        restore={{ sp: 12, heat: 0 }}
        store={store}
      />
    )
    expect(screen.getByRole('img', { name: 'SP 5 of 12' })).toBeTruthy()
    const note = screen.getByRole('note', { name: 'SP restores to 12' })
    expect(note.textContent?.trim()).toBe('12')
    expect(note.querySelector('svg')).toBeTruthy()
    expect(screen.getByRole('note', { name: 'Heat restores to 0' })).toBeTruthy()
    expect(screen.queryByRole('note', { name: /^EP/ })).toBeNull()
    expect(screen.getByText('Mech Bay')).toBeTruthy()
  })
})

describe('a hangar mech', () => {
  test('a Mini with its chassis and where it is', () => {
    const { container } = render(<PlayHangarMech name="Old Faithful" chassis="Mule" note={null} />)
    expect(container.querySelector('.su-entity-mini')).not.toBeNull()
    expect(container.textContent).toContain('Old Faithful')
    // Where it is, a state chip in the Mini's chip group (C8), never loose words.
    const state = container.querySelector(
      ".su-entity-mini__chips [data-chip-class='state'] .su-stat-cell"
    )
    expect(state?.textContent).toBe('In hangar')
  })

  test('a destroyed one says so in place of "In hangar"', () => {
    const { container } = render(<PlayHangarMech name="Wreck" chassis={null} note="Destroyed" />)
    expect(container.querySelector('.su-entity-mini__chips')?.textContent).toBe('Destroyed')
    expect(container.textContent).not.toContain('In hangar')
  })
})

describe('a unit at 0 is Down (r5 A1)', () => {
  test('a pilot at 0 HP and a mech at 0 SP are marked Down; above 0 they are not', () => {
    const { store } = recordingStore()
    const { unmount } = render(
      <>
        <PlayPilotUnit pilot={{ ...pilot, currentHP: 0 }} crawler={null} live store={store} />
        <PlayMechUnit mech={{ ...mech, currentSP: 0 }} place="boarded" live store={store} />
      </>
    )
    expect(screen.getAllByText('Down')).toHaveLength(2)
    // The stamp says Down, not Boarded, while it is.
    expect(screen.queryByText('Boarded')).toBeNull()
    unmount()
    render(
      <>
        <PlayPilotUnit pilot={pilot} crawler={null} live store={store} />
        <PlayMechUnit mech={mech} place="boarded" live store={store} />
      </>
    )
    expect(screen.queryByText('Down')).toBeNull()
  })
})
