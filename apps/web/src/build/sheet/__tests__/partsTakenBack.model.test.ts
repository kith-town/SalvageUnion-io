/** What a later change holds in the Change Log, and the lot a taken-back Fit returns. */

import { describe, expect, test } from 'bun:test'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Mech } from 'game-domain/schemas/mech'
import { mechFixture } from '../../../components/__tests__/fixtures'
import { mountMadeAgain, mountTakenBack } from '../../../lib/cargo/mountsBack'
import { partLot } from '../../../lib/cargo/partLots'
import type { LogChange, LogField } from '../changeLog.model'
import { reverseChange } from '../changeLog.model'
import {
  heldByLater,
  lotsAsTheyAre,
  lotsMovedOn,
  lotsUnfitted,
  mountedIsGone,
  partsTakenBack
} from '../partsTakenBack.model'

const field = (name: string, before: unknown, after: unknown): LogField => ({
  field: name,
  before,
  after
})

const change = (id: string, fields: LogField[], over: Partial<LogChange> = {}): LogChange => ({
  id,
  ts: 0,
  kind: 'manual' as LogChange['kind'],
  state: 'applied',
  lines: [],
  fields,
  ...over
})

function laser(id: string): CargoLot {
  const lot = partLot({ kind: 'system', slug: 'red-laser' })
  if (lot === null) throw new Error('no Red Laser')
  return { ...lot, id }
}

/** The held ones' ids, the changes given and answered oldest first. */
const heldOf = (...oldestFirst: LogChange[]) =>
  heldByLater([...oldestFirst].reverse())
    .map(({ id }) => id)
    .reverse()

describe('heldByLater', () => {
  const [one, two] = [laser('l1'), laser('l2')]
  const fit = change('fit', [field('systems', [], ['red-laser']), field('cargoLots', [one], [])])
  const off = change('off', [field('systems', ['red-laser'], [])])
  const store = change('store', [field('cargoLots', [], [two])], { stored: true })
  const fitAgain = change('fit-2', [
    field('systems', [], ['red-laser']),
    field('cargoLots', [two], [])
  ])

  test('a removal waits for its stored part, and the store for the part fitted from it', () => {
    expect(heldOf(off, store)).toEqual(['off'])
    expect(heldOf(off, store, fitAgain)).toEqual(['off', 'store'])
    // The Fit taken back: the lot is in the hold again.
    const undone = change(
      'undo',
      [field('systems', ['red-laser'], []), field('cargoLots', [], [two])],
      { reverses: { id: 'fit-2', again: false } }
    )
    expect(heldOf(off, store, { ...fitAgain, reversed: true }, undone)).toEqual(['off'])
  })

  test('a stored lot holds the one removal it came from, a spare loaded none', () => {
    const loaded = change('load', [field('cargoLots', [], [two])])
    expect(heldOf(off, loaded)).toEqual([])
    const first = change('first', [field('systems', ['red-laser', 'red-laser'], ['red-laser'])])
    expect(heldOf(first, off, store)).toEqual(['off'])
    // The Damaged one was stored, not the Intact one removed after it.
    const damaged = change('damaged', [
      field('systems', ['red-laser', 'red-laser'], ['red-laser']),
      field('systemConditions', { 'red-laser': 'damaged' }, {})
    ])
    const lot = partLot({ kind: 'system', slug: 'red-laser', damaged: true })
    const kept = change('kept', [field('cargoLots', [], [lot])], { stored: true })
    expect(heldOf(damaged, off, kept)).toEqual(['damaged'])
  })

  test('a part’s mark waits only for a removal that stands, or one undone since the mark', () => {
    const removal = change('off', [field('systems', ['a', 'a'], ['a'])])
    const mark = change('mark', [field('systemConditions', {}, { a: 'damaged' })])
    const back = change('back', [field('systems', ['a'], ['a', 'a'])], {
      reverses: { id: 'off', again: false }
    })
    const again = change('again', [field('systems', ['a', 'a'], ['a'])], {
      reverses: { id: 'off', again: true }
    })
    const undone = { ...removal, reversed: true }
    expect(heldOf(mark, removal)).toEqual(['mark'])
    expect(heldOf(removal, mark)).toEqual([])
    expect(heldOf(mark, undone, back)).toEqual([])
    expect(heldOf(undone, mark, back)).toEqual(['mark'])
    expect(heldOf(removal, mark, back, again)).toEqual([])
  })

  test('a Fit alone is held by nothing', () => {
    expect(heldOf(fit)).toEqual([])
  })
})

test('mountedIsGone: a copy that was there before is not the one put on', () => {
  const fields = [{ field: 'systems', before: ['red-laser'], after: ['red-laser', 'red-laser'] }]
  expect(mountedIsGone({ fields, ts: 0 }, { systems: ['red-laser'] })).toBe(true)
  expect(mountedIsGone({ fields, ts: 0 }, { systems: ['red-laser', 'x', 'red-laser'] })).toBe(false)
  const off = [{ field: 'systems', before: ['red-laser'], after: [] }]
  expect(mountedIsGone({ fields: off, ts: 0 }, { systems: [] })).toBe(false)
  // The first of two taken back since: the second is still there, first by now.
  const now = mechFixture({ id: 'm-counted', systems: ['red-laser', 'red-laser'] })
  const second = {
    fields: [field('systems', ['red-laser'], ['red-laser', 'red-laser'])],
    ts: Date.now()
  }
  const left = { ...now, systems: ['red-laser'] }
  mountTakenBack('m-counted', 'red-laser', 1)
  expect(mountedIsGone(second, left)).toBe(false)
  expect(reverseChange(second, now)).toMatchObject({ systems: ['red-laser'] })
  mountMadeAgain('m-counted', 'red-laser', 1)
  expect(mountedIsGone(second, left)).toBe(true)
})

describe('lotsUnfitted', () => {
  const lot = laser('l1')
  const fitted = change('fit', [field('systems', [], ['red-laser']), field('cargoLots', [lot], [])])
  const back = (over: Partial<Mech>) => {
    const half = { patch: { cargoLots: [lot] as unknown[] }, now: { cargoLots: [] } }
    const ok = lotsUnfitted(fitted, mechFixture({ ...over, id: 'm' }), [half])
    return ok ? half.patch.cargoLots : null
  }

  test('returns the part as it is now, and none where it is Destroyed or gone', () => {
    expect(back({ systems: ['red-laser'] })).toEqual([lot])
    expect(
      back({ systems: ['red-laser'], systemConditions: { 'red-laser': 'damaged' } })
    ).toMatchObject([{ id: 'l1', part: { damaged: true } }])
    expect(
      back({ systems: ['red-laser'], systemConditions: { 'red-laser': 'destroyed' } })
    ).toBeNull()
    expect(back({ systems: [] })).toBeNull()
  })
})

test('an addition made with a mark on another part, offline, takes both back', () => {
  const fields = [
    field('systems', ['rigging-arm'], ['rigging-arm', 'red-laser']),
    field('systemConditions', undefined, { 'rigging-arm': 'damaged' })
  ]
  const now = { systems: ['rigging-arm', 'red-laser'], modules: [] }
  const marked = { ...now, systemConditions: { 'rigging-arm': 'damaged' } }
  expect(partsTakenBack({ fields: fields.slice(0, 1) }, marked)).toEqual({
    systems: ['rigging-arm']
  })
  const back = reverseChange({ fields }, marked)
  expect(back.systems).toEqual(['rigging-arm'])
  expect(back.systemConditions ?? {}).toEqual({})
})

test('a stored part’s repair taken back leaves it Damaged, and is not taken back once the part is gone', () => {
  const whole = laser('l1')
  const broken = { ...whole, part: { ...whole.part, damaged: true } } as CargoLot
  const repaired = { fields: [field('cargoLots', [broken], [whole])] }
  const half = { ...repaired, now: { cargoLots: [whole] }, patch: { cargoLots: [broken] } }
  const pool = { fields: [], now: { cargoLots: [] }, patch: { scrapPool: { tl1: 1 } } }
  lotsAsTheyAre([half, pool])
  expect(half.patch.cargoLots).toEqual([broken])
  expect(lotsMovedOn([half, pool])).toBe(false)
  expect(lotsMovedOn([{ ...repaired, now: { cargoLots: [] } }, pool])).toBe(true)
})
