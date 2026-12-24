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
