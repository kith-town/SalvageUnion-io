/**
 * A roll that destroys a System or a Module asks which one on the strip and
 * marks the player's pick, never one of its own (surfaces §3).
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Mech } from 'game-domain/schemas/mech'
import type { ReactNode } from 'react'
import { getEntitySlug, SalvageUnionReference } from 'salvageunion-reference'
import { mechFixture } from '../../components/__tests__/fixtures'
import { toast } from '../../components/index'
import { itemEconomy } from '../../lib/rules/mechItems'
import { PartLossAsk } from '../PartLossAsk'
import { clearLosses, noteLoss, overloadLoss, standingParts, tableLoss } from '../partLoss.model'
import type { PlayStore } from '../play.model'
import { clearPlayRolls, recordPlayRoll } from '../playRolls.model'
import { useScreenNotices } from '../tableStripSlot.model'
import {
  clearDownResults,
  downResult,
  onPlayTableAsked,
  openDownResult,
  tablePicked,
  zeroVitalNotice
} from '../zeroVital.model'

/** The strip, as far as a test needs it: each notice's words and controls. */
function Strip() {
  return (
    <>
      {useScreenNotices().map(notice => (
        <div key={notice.key}>
          {notice.title}
          {notice.actions as ReactNode}
        </div>
      ))}
    </>
  )
}

function show(over: Partial<Mech> = {}, canWrite = true) {
  let mech = mechFixture({ id: 'm', name: 'Buzzard', systems: ['red-laser', 'red-laser'], ...over })
  const store = {
    get: () => mech,
    update: async (_type: string, _id: string, patch: Partial<Mech>) => {
      mech = { ...mech, ...patch }
    }
  } as unknown as PlayStore
  const ui = () => (
    <>
      <Strip />
      <PartLossAsk mech={mech} store={store} canWrite={canWrite} />
    </>
  )
  const { rerender } = render(ui())
  const change = (patch: Partial<Mech>) => {
    mech = { ...mech, ...patch }
    act(() => rerender(ui()))
  }
  return Object.assign(() => mech, { change })
}

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })

afterEach(() => {
  cleanup()
  clearLosses()
  clearDownResults()
  clearPlayRolls()
  toast.dismiss()
})

describe('what a roll destroys', () => {
  test('is read off the rolled row, a Bio-Chassis’s own tables too', () => {
    expect(tableLoss('Critical Damage', 4)).toBe('system')
    expect(tableLoss('Critical Damage', 8)).toBe('module')
    expect(tableLoss('Critical Damage', 15)).toBeNull()
    expect(tableLoss('Bio-Chassis Damage Table', 2)).toBe('system')
    expect(tableLoss('Bio-Chassis Damage Table', 7)).toBe('module')
    expect(tableLoss('Bio-Chassis Damage Table', 5)).toBeNull()
    expect(tableLoss('Critical Injury', 4)).toBeNull()
    const result = { roll: 3, overloaded: true }
    expect(overloadLoss({ result: { ...result, outcome: 'module-destroyed' } } as never)).toBe(
      'module'
    )
    expect(overloadLoss({ result: { ...result, outcome: 'overheat' } } as never)).toBeNull()
  })

  test('a Destroyed copy is no choice, and copies alike are one', () => {
    const mech = mechFixture({
      id: 'm',
      systems: ['red-laser', 'red-laser', 'red-laser', 'red-laser'],
      systemConditions: { 'red-laser': 'destroyed', 'red-laser#3': 'damaged' }
    })
    expect(standingParts(mech, 'system')).toEqual([
      { key: 'red-laser#2', name: 'Red Laser', damaged: false },
      { key: 'red-laser#3', name: 'Red Laser', damaged: true }
    ])
  })

  test('two of one System with different Uses left are two choices', () => {
    const item = SalvageUnionReference.Systems.all().find(each => itemEconomy(each).maxUses > 0)
    if (item === undefined) throw new Error('no System with Uses')
    const slug = getEntitySlug(item)
    const mech = mechFixture({
      id: 'm',
      systems: [slug, slug],
      itemUses: { [`${slug}#2`]: 0 }
    })
    expect(standingParts(mech, 'system').map(part => part.uses?.left === 0)).toEqual([false, true])
  })
})

describe('asking which one', () => {
  test('nothing changes until the player picks; the pick is marked, with its Undo', async () => {
    const now = show({ systemConditions: { 'red-laser#2': 'damaged' } })
    act(() => noteLoss('m', 'system'))
    expect(screen.getByText(/Buzzard loses a System\./)).toBeTruthy()
    expect(now().systemConditions).toEqual({ 'red-laser#2': 'damaged' })
    await press('Choose the System')
    await press('Red Laser (Damaged)')
    await press('Mark it Destroyed')
    expect(now().systemConditions).toEqual({ 'red-laser#2': 'destroyed' })
    expect(screen.queryByText(/loses a System/)).toBeNull()
    const undo = toast.getToasts().find(t => t.id === 'loss:m')
    await act(async () => undo?.action?.onClick(new MouseEvent('click')))
    expect(now().systemConditions).toEqual({ 'red-laser#2': 'damaged' })
    // The Mech still loses one: the choice is offered again.
    expect(screen.getByText(/loses a System/)).toBeTruthy()
  })

  test('a copy off since the pick asks again: its key is another’s now', async () => {
    const now = show({
      systems: ['red-laser', 'red-laser', 'red-laser'],
      systemConditions: { 'red-laser#2': 'damaged' }
    })
    act(() => noteLoss('m', 'system'))
    await press('Choose the System')
    await press('Red Laser (Damaged)')
    now.change({
      systems: ['red-laser', 'red-laser'],
      systemConditions: { 'red-laser': 'damaged' }
    })
    await press('Mark it Destroyed')
    expect(now().systemConditions).toEqual({ 'red-laser': 'damaged' })
  })

  test('Skip marks nothing and takes the line down', async () => {
    const now = show()
    act(() => noteLoss('m', 'system'))
    await press('Skip')
    expect(screen.queryByText(/loses a System/)).toBeNull()
    expect(now().systemConditions).toBeUndefined()
  })

  test('nothing is asked with no such part standing, or of a reader', () => {
    show()
    act(() => noteLoss('m', 'module'))
    expect(screen.queryByText(/loses a Module/)).toBeNull()
    cleanup()
    clearLosses()
    show({}, false)
    act(() => noteLoss('m', 'system'))
    expect(screen.queryByText(/loses a System/)).toBeNull()
  })

  test('a loss with none left to choose does not keep back the next one', () => {
    show({
      systemConditions: { 'red-laser': 'destroyed', 'red-laser#2': 'destroyed' },
      modules: ['comms-module']
    })
    act(() => {
      for (const kind of ['system', 'system', 'module'] as const) noteLoss('m', kind)
    })
    expect(screen.getByText(/loses a Module/)).toBeTruthy()
  })

  test('with two of the viewer’s Mechs Down, a roll made for neither charges neither, and each keeps its button', () => {
    const stop = onPlayTableAsked(() => {})
    show()
    for (const id of ['m', 'other'])
      act(() =>
        zeroVitalNotice(
          { kind: 'mech', unit: { id, name: id, chassisRef: 'mule' } },
          'currentSP',
          4,
          0
        )
      )
    act(() => {
      recordPlayRoll({ tableName: 'Critical Damage', rolls: [3], label: 'Critical Damage' })
    })
    expect(screen.queryByText(/loses a System/)).toBeNull()
    expect(screen.getAllByRole('button', { name: /Critical Damage/ })).toHaveLength(2)
    stop()
  })

  test('a Down Mech’s own Critical Damage roll asks; the same table rolled with none Down does not', () => {
    // A Play screen's Tables section is there to roll it.
    const stop = onPlayTableAsked(() => {})
    show()
    const roll = () =>
      act(() => {
        recordPlayRoll({ tableName: 'Critical Damage', rolls: [3], label: 'Critical Damage' })
      })
    roll()
    expect(screen.queryByText(/loses a System/)).toBeNull()
    act(() =>
      zeroVitalNotice(
        { kind: 'mech', unit: { id: 'm', name: 'Buzzard', chassisRef: 'mule' } },
        'currentSP',
        4,
        0
      )
    )
    roll()
    expect(screen.getByText(/loses a System/)).toBeTruthy()
    stop()
  })
  test('a re-roll from its card takes the first roll’s place; any other roll there is not its own', () => {
    const stop = onPlayTableAsked(() => {})
    show({ modules: ['comms-module'] })
    const roll = (die: number) =>
      act(() => {
        recordPlayRoll({ tableName: 'Critical Damage', rolls: [die], label: 'Critical Damage' })
      })
    const vital = (from: number, to: number) =>
      act(() =>
        zeroVitalNotice(
          { kind: 'mech', unit: { id: 'm', name: 'Buzzard', chassisRef: 'mule' } },
          'currentSP',
          from,
          to
        )
      )
    vital(4, 0)
    roll(3)
    expect(screen.getByText(/loses a System/)).toBeTruthy()
    // Rolled again in the open table, for an NPC as it may be.
    roll(8)
    expect(screen.getByText(/loses a System/)).toBeTruthy()
    expect(screen.queryByText(/loses a Module/)).toBeNull()
    const reopen = () => openDownResult('m', { table: 'Critical Damage', text: '' })
    reopen()
    roll(8)
    expect(screen.queryByText(/loses a System/)).toBeNull()
    expect(screen.getByText(/loses a Module/)).toBeTruthy()
    // One press, one re-roll.
    roll(15)
    expect(screen.getByText(/loses a Module/)).toBeTruthy()
    // Opened from its card, then from the list instead.
    reopen()
    tablePicked()
    roll(15)
    expect(screen.getByText(/loses a Module/)).toBeTruthy()
    reopen()
    roll(15)
    expect(screen.queryByText(/loses a/)).toBeNull()
    // Up again: its card's press has gone with its result.
    reopen()
    vital(0, 2)
    roll(3)
    expect(screen.queryByText(/loses a/)).toBeNull()
    stop()
  })
  test('with a second unit Down and waiting, a re-roll from the first’s card is the first’s', () => {
    const stop = onPlayTableAsked(() => {})
    show({ modules: ['comms-module'] })
    const roll = (die: number) =>
      act(() => {
        recordPlayRoll({ tableName: 'Critical Damage', rolls: [die], label: 'Critical Damage' })
      })
    const down = (id: string, name: string) =>
      act(() =>
        zeroVitalNotice({ kind: 'mech', unit: { id, name, chassisRef: 'mule' } }, 'currentSP', 4, 0)
      )
    down('m', 'Buzzard')
    roll(3)
    down('n', 'Magpie')
    act(() => openDownResult('m', { table: 'Critical Damage', text: '' }))
    roll(8)
    expect(screen.getByText(/Buzzard loses a Module/)).toBeTruthy()
    // The second still has its own roll to make.
    expect(screen.getByRole('button', { name: /Critical Damage/ })).toBeTruthy()
    expect(downResult('n')).toBeNull()
    // One that goes Down after that takes the table’s next roll as its own.
    down('n', 'Magpie')
    roll(15)
    expect(screen.getByText(/Buzzard loses a Module/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Critical Damage/ })).toBeNull()
    stop()
  })
  test('a re-roll after the part was marked offers to restore it, and asks for its own', async () => {
    const stop = onPlayTableAsked(() => {})
    const mech = show({ systems: ['red-laser'], modules: ['comms-module'] })
    const roll = (die: number) =>
      act(() => {
        recordPlayRoll({ tableName: 'Critical Damage', rolls: [die], label: 'Critical Damage' })
      })
    act(() =>
      zeroVitalNotice(
        { kind: 'mech', unit: { id: 'm', name: 'Buzzard', chassisRef: 'mule' } },
        'currentSP',
        4,
        0
      )
    )
    roll(3)
    await press('Choose the System')
    await press('Red Laser')
    await press('Mark it Destroyed')
    expect(mech().systemConditions).toEqual({ 'red-laser': 'destroyed' })
    act(() => openDownResult('m', { table: 'Critical Damage', text: '' }))
    roll(8)
    expect(screen.getByText(/loses a Module/)).toBeTruthy()
    const line = toast.getToasts().find(t => t.id === 'loss:m') as {
      action?: { label: string; onClick: (e: never) => void }
    }
    expect(line.action?.label).toBe('Restore it')
    await act(async () => line.action?.onClick(undefined as never))
    expect(mech().systemConditions).toEqual({ 'red-laser': 'intact' })
    expect(screen.queryByText(/loses a System/)).toBeNull()
    stop()
  })
})
