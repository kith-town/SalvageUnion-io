/** The crawler sheet's craft panel (`CraftingBay`) against writes still on their way. */

import { afterEach, expect, mock, test } from 'bun:test'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { crawlerFixture, mechFixture } from '../../components/__tests__/fixtures'
import { toast } from '../../components/index'
import { loadoutTurn, writeInTurn } from '../../lib/writeInTurn'
import { CraftingBay } from '../CraftingBay'
import type { PlayStore } from '../play.model'

afterEach(() => {
  toast.dismiss()
  cleanup()
})

test('a part crafted onto a Mech waits for a mark on its way there', async () => {
  const mech = mechFixture({ id: 'm', systems: [], modules: [] })
  const crawler = crawlerFixture({
    id: 'c',
    name: 'Tenacity',
    techLevel: 2,
    crawlerBays: [],
    scrapPool: { tl2: 40 }
  })
  const sent = mock(async () => {})
  const store = {
    get: (kind: string) => (kind === 'mech' ? mech : crawler),
    transfer: sent
  } as unknown as PlayStore
  render(<CraftingBay crawler={crawler} mech={mech} store={store} canWrite />)
  await act(async () => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Red Laser' } })
  })
  let land = () => {}
  void writeInTurn(loadoutTurn('m'), () => new Promise<void>(done => (land = done)))
  const [button] = screen.getAllByRole('button', { name: /^Craft onto / })
  if (!button) throw new Error('nothing to mount')
  await act(async () => fireEvent.click(button))
  expect(sent).not.toHaveBeenCalled()
  await act(async () => land())
  expect(sent).toHaveBeenCalledTimes(1)
})

/** The bay over a crawler with this Tech Level 2 Scrap, each batch it sends landing in the store. */
async function bay(scrap: number) {
  let crawler = crawlerFixture({
    id: 'c-store',
    name: 'Tenacity',
    techLevel: 2,
    crawlerBays: [],
    scrapPool: { tl2: scrap }
  })
  const sent = mock(async (ops: { updates: { patch: object }[] }) => {
    for (const u of ops.updates) crawler = { ...crawler, ...u.patch }
  })
  const store = { get: () => crawler, transfer: sent } as unknown as PlayStore
  render(<CraftingBay crawler={crawler} mech={null} store={store} canWrite />)
  await act(async () => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Red Laser' } })
  })
  return { sent, tl2: () => crawler.scrapPool?.tl2 }
}

const undo = () => {
  const line = toast.getToasts().find(t => t.id === 'craft:c-store')
  return line && 'action' in line ? (line.action as { onClick: (e: never) => void }) : undefined
}

test('a part crafted and stored spends Scrap, and Undo gives it back', async () => {
  const { sent, tl2 } = await bay(40)
  const [button] = screen.getAllByRole('button', { name: 'Craft and store' })
  if (!button) throw new Error('nothing to store')
  await act(async () => fireEvent.click(button))
  expect(sent).toHaveBeenCalledTimes(1)
  expect(tl2()).toBeLessThan(40)
  await act(async () => undo()?.onClick({} as never))
  expect(sent).toHaveBeenCalledTimes(2)
  expect(tl2()).toBe(40)
})

test('short of Scrap, a craft is off', async () => {
  const { sent } = await bay(0)
  for (const button of screen.getAllByRole('button', { name: 'Craft and store' })) {
    expect((button as HTMLButtonElement).disabled).toBe(true)
  }
  expect(sent).not.toHaveBeenCalled()
})
