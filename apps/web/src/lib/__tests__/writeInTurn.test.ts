/** A step that waits out a dropped connection does not hold back the writes after it. */

import { afterEach, expect, test } from 'bun:test'
import { resetSync } from '../../replica/sync'
import { inPartnerTurn } from '../partnerTurn'
import { inUnitTurns, loadoutTurn, pilotTurn, scrapTurn, writeInTurn } from '../writeInTurn'

afterEach(() => resetSync())

test('a change to several units waits for each of their turns, and takes none twice', async () => {
  const lands: (() => void)[] = []
  const out = () => new Promise<void>(done => lands.push(done))
  void writeInTurn(loadoutTurn('m'), out)
  void writeInTurn(scrapTurn('c'), out)
  const units = [
    { type: 'crawler', id: 'c' },
    { type: 'mech', id: 'm' },
    { type: 'mech', id: 'm' }
  ]
  const ran: string[] = []
  const undo = inUnitTurns(units, async () => ran.push('undo'))
  lands[0]?.()
  await Bun.sleep(0)
  expect(ran).toEqual([])
  lands[1]?.()
  await undo
  expect(ran).toEqual(['undo'])
})

test('an Undo among quick marks, each in the pilot’s turn and then its companions’, locks nothing up', async () => {
  const ran: string[] = []
  const mark = (name: string) =>
    writeInTurn(pilotTurn('p'), () =>
      inPartnerTurn('p', async () => {
        await Bun.sleep(1)
        ran.push(name)
      })
    )
  const marks = [mark('motto'), mark('keepsake')]
  const undo = inUnitTurns([{ type: 'pilot', id: 'p' }], async () => ran.push('undo'))
  await Promise.all([...marks, undo, mark('background')])
  expect(ran).toEqual(['motto', 'keepsake', 'undo', 'background'])
})
