/**
 * A downed Opposition's wreck (Core Book pp.246, 248): what `wreckOf` says it
 * leaves, and the Salvage control on its box, which rolls Mech Salvage, offers
 * only what the band allows, and settles the haul into the crawler once.
 */

import { describe, expect, test } from 'bun:test'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { Wreck } from 'game-domain/rules/wreck'
import type { Crawler } from 'game-domain/schemas/crawler'
import { SalvageUnionReference } from 'salvageunion-reference'
import type { rollForTable } from '../../../components/index'
import { onPlayRoll } from '../../playRolls.model'
import { newTrayNpc, readTrayNpc } from '../opposition.model'
import { PlayWreckSalvage } from '../PlayWreckSalvage'
import type { PlayMediator } from '../usePlayMediator'
import { wreckOf } from '../wreck.model'

const NOW = '2026-10-24T00:00:00.000Z'

function downedHauler() {
  const mule = SalvageUnionReference.Chassis.getByName('Mule')
  const hauler = mule?.patterns?.find(p => p.name === 'Hauler')
  if (mule === undefined || hauler === undefined) throw new Error('no Mule Hauler')
  const body = { ...newTrayNpc('chassis', mule, [], NOW, { pattern: hauler }), currentHp: 0 }
  return readTrayNpc({ _id: 'n1', body })
}

const dice =
  (die: number): typeof rollForTable =>
  async () =>
  () =>
    die

describe('wreckOf', () => {
  test('a downed Mech leaves its Chassis and the parts its pattern mounts', () => {
    const wreck = wreckOf(downedHauler())
    if (wreck?.kind !== 'mech') throw new Error('expected a mech wreck')
    expect(wreck.parts[0]).toMatchObject({ kind: 'chassis', name: 'Mule', techLevel: 1 })
    expect(wreck.parts.length).toBeGreaterThan(1)
    expect(wreck.parts.slice(1).every(p => p.kind !== 'chassis')).toBe(true)
  })

  test('a Vehicle is scrapped for its Salvage Value; a squad leaves nothing', () => {
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    const squad = SalvageUnionReference.Squads.all()[0]
    if (vehicle === undefined || squad === undefined) throw new Error('no reference')
    expect(
      wreckOf(readTrayNpc({ _id: 'v', body: newTrayNpc('vehicles', vehicle, [], NOW) }))
    ).toEqual({
      kind: 'scrap',
      techLevel: vehicle.techLevel as number,
      salvageValue: vehicle.salvageValue as number
    })
    expect(
      wreckOf(readTrayNpc({ _id: 's', body: newTrayNpc('squads', squad, [], NOW) }))
    ).toBeNull()
  })

  test('a Vehicle off the scrap tiers, or worth nothing, and an NPC with no record leave nothing', () => {
    const vehicle = SalvageUnionReference.Vehicles.all()[0]
    if (vehicle === undefined) throw new Error('no reference')
    const npc = readTrayNpc({ _id: 'v', body: newTrayNpc('vehicles', vehicle, [], NOW) })
    const withEntity = (over: Record<string, unknown>) => ({
      ...npc,
      entity: { ...npc.entity, ...over } as typeof npc.entity
    })
    expect(wreckOf(withEntity({ techLevel: 7 }))).toBeNull()
    expect(wreckOf(withEntity({ salvageValue: 0 }))).toBeNull()
    expect(wreckOf({ ...npc, entity: null })).toBeNull()
  })
})

describe('the Salvage control', () => {
  type Haul = Parameters<PlayMediator['salvageWreck']>[1]
  const kept: (number | readonly number[])[] = []
  function renderSalvage(
    die: number,
    settled: Haul[],
    over: { hasCrawler?: boolean; salvageRoll?: number | null } = {}
  ) {
    const npc = { ...downedHauler(), salvageRoll: over.salvageRoll ?? null }
    const wreck = wreckOf(npc) as Wreck
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreck}
        canWrite
        hasCrawler={over.hasCrawler ?? true}
        mechs={[{ id: 'm1', label: "Pickle's Mule" }]}
        onRoll={async (_npc, roll) => {
          kept.push(roll)
        }}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
        }}
        rollFor={dice(die)}
      />
    )
  }
  const onCrawler = (haul: Haul | undefined) => {
    if (typeof haul !== 'function') throw new Error('expected a crawler haul')
    return haul(crawler)
  }

  const crawler = { scrapPool: {}, cargoLots: [] } as unknown as Crawler

  test('an 11–19 offers the Chassis or one part, and offers the pick to the crew', async () => {
    const settled: Haul[] = []
    renderSalvage(15, settled)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the die on Mech Salvage' }))
    })
    const chassis = screen.getByRole('button', { name: /^Mule · T1/ })
    fireEvent.click(chassis)
    // Picking the Chassis uses the band's one pick: every other part waits.
    const others = screen
      .getAllByRole('button', { pressed: false })
      .filter(b => b.textContent?.includes(' · T'))
    expect(others.every(b => (b as HTMLButtonElement).disabled)).toBe(true)
    // The crew picks a wreck's part (r7 D8): the Mediator's pick goes to the table.
    await act(async () => {
      fireEvent.click(screen.getByText('Offer to the crew'))
    })
    expect(settled).toHaveLength(1)
    const haul = settled[0]
    if (haul === undefined || typeof haul === 'function') throw new Error('expected an offer')
    expect(haul.mechId).toBeNull()
    expect(haul.lots[0]).toMatchObject({ name: 'Mule (Damaged)' })
    expect(haul.offer?.band).toBe('meat')
    const chassisKey = haul.offer?.parts.find(p => p.kind === 'chassis')?.key
    expect(haul.offer?.picked).toEqual(chassisKey === undefined ? [] : [chassisKey])
    expect(chassisKey).toBeDefined()
    expect(haul.offer?.parts.length).toBeGreaterThan(1)
  })

  test('a 1 takes nothing, and settles the wreck', async () => {
    const settled: Haul[] = []
    renderSalvage(1, settled)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the die on Mech Salvage' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByText('Nothing to take: settle it'))
    })
    expect(onCrawler(settled[0])).toBeNull()
  })

  test('a 2–5 pays half the Chassis in Scrap to the pool', async () => {
    const settled: Haul[] = []
    renderSalvage(3, settled)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the die on Mech Salvage' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByText(/^Take \d+ Tech 1 Scrap to the crawler$/))
    })
    expect(onCrawler(settled[0])?.scrapPool?.tl1).toBeGreaterThan(0)
  })

  test('the roll is kept with the wreck; rolling again asks first (r5 B1)', async () => {
    kept.length = 0
    renderSalvage(15, [], { salvageRoll: 6 })
    // A kept 6 reads as rolled: no Roll the die, its picks offered.
    expect(screen.queryByRole('button', { name: 'Roll the die on Mech Salvage' })).toBeNull()
    expect(
      screen.getByText('Pick what to take, Damaged. Everything else is destroyed.')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Roll again' }))
    expect(kept).toEqual([])
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('This wreck rolled 6')
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Roll again' }))
    })
    expect(kept).toEqual([15])
  })

  test('a pick can go to a crew Mech’s hold, and with no crawler the Mechs are offered (r5 B2)', async () => {
    const settled: Haul[] = []
    renderSalvage(15, settled, { hasCrawler: false })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Roll the die on Mech Salvage' }))
    })
    expect(
      screen.getByText('This Campaign has no crawler: give it to a Mech’s cargo.')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Mule · T1/ }))
    await act(async () => {
      fireEvent.click(screen.getByText("Take to Pickle's Mule"))
    })
    const haul = settled[0]
    if (haul === undefined || typeof haul === 'function') throw new Error('expected a Mech haul')
    expect(haul.mechId).toBe('m1')
    expect(haul.lots[0]).toMatchObject({ name: 'Mule (Damaged)' })
    // Its holder may change the pick too (r7 D8).
    expect(haul.offer?.band).toBe('meat')
  })

  test('once salvaged, nothing is left to take', () => {
    const npc = { ...downedHauler(), salvaged: true }
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreckOf(npc) as Wreck}
        canWrite
        hasCrawler
        onRoll={async () => undefined}
        onSettle={async () => undefined}
      />
    )
    expect(screen.getByText('Salvaged: nothing is left to take.')).toBeTruthy()
  })
})

describe('a downed Meld (Core Book p.288)', () => {
  test('rolls for each piece as it is taken: a 20 is Active, the rest Inert', async () => {
    const meld = SalvageUnionReference.Meld.all().find(m => (m.salvageValue ?? 0) > 1)
    if (meld === undefined) throw new Error('no Meld worth two')
    const count = meld.salvageValue as number
    const npc = readTrayNpc({
      _id: 'm1',
      body: { ...newTrayNpc('meld', meld, [], NOW), currentHp: 0 }
    })
    const wreck = wreckOf(npc)
    expect(wreck).toEqual({ kind: 'nanite', count, inert: false })
    const settled: unknown[] = []
    const rolls = [20]
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreck as Wreck}
        canWrite
        hasCrawler
        onRoll={async () => undefined}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
          if (settled.length === 1) throw new Error('refused')
        }}
        rollD20={() => rolls.pop() ?? 7}
      />
    )
    const press = () =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Nanite Salvage/ }))
      })
    await press()
    // Refused, it goes again with the dice that fell.
    await press()
    expect(settled).toHaveLength(2)
    const haul = settled[1]
    if (typeof haul !== 'function') throw new Error('expected a crawler haul')
    expect(haul({ scrapPool: { inertNanites: 1 }, cargoLots: [] } as unknown as Crawler)).toEqual({
      scrapPool: { inertNanites: count, activeNanites: 1 }
    })
  })

  test('a Meld’s dice kept on its row are the ones taken, after a reload too', async () => {
    const meld = SalvageUnionReference.Meld.all().find(m => m.salvageValue === 3)
    if (meld === undefined) throw new Error('no Meld worth three')
    const body = { ...newTrayNpc('meld', meld, [], NOW), currentHp: 0, naniteRolls: [20, 4, 5] }
    const npc = readTrayNpc({ _id: 'm-kept', body })
    const settled: unknown[] = []
    const kept: unknown[] = []
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreckOf(npc) as Wreck}
        canWrite
        hasCrawler
        onRoll={async (_npc, rolled) => kept.push(rolled)}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
        }}
        rollD20={() => 20}
      />
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Nanite Salvage/ }))
    })
    expect(kept).toEqual([])
    const haul = settled[0]
    if (typeof haul !== 'function') throw new Error('expected a crawler haul')
    expect(haul({ scrapPool: {}, cargoLots: [] } as unknown as Crawler)).toEqual({
      scrapPool: { inertNanites: 2, activeNanites: 1 }
    })
  })

  test('dice its row refuses are never on the log, and pay nothing', async () => {
    const meld = SalvageUnionReference.Meld.all().find(m => m.salvageValue === 3)
    if (meld === undefined) throw new Error('no Meld worth three')
    const body = { ...newTrayNpc('meld', meld, [], NOW), currentHp: 0 }
    const npc = readTrayNpc({ _id: 'm-two-tabs', body })
    const settled: unknown[] = []
    const logged: unknown[] = []
    const stop = onPlayRoll(roll => logged.push(roll))
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreckOf(npc) as Wreck}
        canWrite
        hasCrawler
        onRoll={async () => {
          throw new Error('Its dice are already rolled')
        }}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
        }}
      />
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Nanite Salvage/ }))
    })
    stop()
    expect(settled).toEqual([])
    expect(logged).toEqual([])
  })

  test('goes to the crawler even when the crawler loads after the crew Mechs', async () => {
    const meld = SalvageUnionReference.Meld.all().find(m => (m.salvageValue ?? 0) > 1)
    if (meld === undefined) throw new Error('no Meld worth two')
    const npc = readTrayNpc({
      _id: 'm3',
      body: { ...newTrayNpc('meld', meld, [], NOW), currentHp: 0 }
    })
    const settled: unknown[] = []
    const box = (hasCrawler: boolean) => (
      <PlayWreckSalvage
        npc={npc}
        wreck={wreckOf(npc) as Wreck}
        canWrite
        hasCrawler={hasCrawler}
        mechs={[{ id: 'mech-1', label: 'Scrapper' }]}
        onRoll={async () => undefined}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
        }}
      />
    )
    const { rerender } = render(box(false))
    rerender(box(true))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Nanite Salvage/ }))
    })
    expect(typeof settled[0]).toBe('function')
  })

  test('the Behemoth leaves its Max SP in Inert Nanites (p.290)', () => {
    const behemoth = SalvageUnionReference.Meld.all().find(m => m.salvageValue === undefined)
    if (behemoth === undefined) throw new Error('no Meld without a Salvage Value')
    const npc = readTrayNpc({ _id: 'm2', body: newTrayNpc('meld', behemoth, [], NOW) })
    expect(wreckOf(npc)).toEqual({ kind: 'nanite', count: npc.maxHp ?? 0, inert: true })
  })
})

describe('a downed Bio-Titan (r8 B7)', () => {
  function downedScylla() {
    const titan = SalvageUnionReference.BioTitans.getByName('Scylla')
    if (titan === undefined) throw new Error('no Scylla')
    return readTrayNpc({
      _id: 's1',
      body: { ...newTrayNpc('bio-titans', titan, [], NOW), currentHp: 0 }
    })
  }

  test('leaves Bio-Salvage equal to its SP, into the crawler’s pool (Core Book p.275)', async () => {
    const npc = downedScylla()
    const wreck = wreckOf(npc)
    expect(wreck).toEqual({ kind: 'bio', bioSalvage: 39 })
    const settled: unknown[] = []
    render(
      <PlayWreckSalvage
        npc={npc}
        wreck={wreck as Wreck}
        canWrite
        hasCrawler
        onRoll={async () => undefined}
        onSettle={async (_npc, haul) => {
          settled.push(haul)
        }}
      />
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Take 39 Bio-Salvage to the crawler' }))
    })
    const haul = settled[0]
    if (typeof haul !== 'function') throw new Error('expected a crawler haul')
    expect(haul({ scrapPool: { bio: 2 }, cargoLots: [] } as unknown as Crawler)).toEqual({
      scrapPool: { bio: 41 }
    })
  })
})
