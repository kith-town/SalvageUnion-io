import { describe, expect, test } from 'bun:test'
import { downReading, gauge, pool } from '../readings'

describe('downReading (r6 C6)', () => {
  test('0 SP is Down and needs repair', () => {
    expect(downReading([{ label: 'SP', value: '0/15' }])).toEqual([
      { label: 'Down', value: 'needs repair', chip: 'state' }
    ])
  })
  test('0 HP is Down', () => {
    expect(downReading([{ label: 'HP', value: '0/10' }])).toEqual([
      { label: 'Down', value: '', chip: 'state' }
    ])
  })
  test('a unit with something left, or no max, is not Down', () => {
    expect(downReading([{ label: 'SP', value: '10/15' }])).toEqual([])
    expect(downReading([{ label: 'HP', value: '0/0' }])).toEqual([])
    expect(downReading([{ label: 'EP', value: '0/6' }])).toEqual([])
  })
})

describe('pool', () => {
  test('current/max, an absent current full, nothing without a max', () => {
    expect(pool('HP', 4, 10)).toEqual([{ label: 'HP', value: '4/10' }])
    expect(pool('HP', null, 10)).toEqual([{ label: 'HP', value: '10/10' }])
    expect(pool('HP', 4, null)).toEqual([])
    expect(pool('HP', 12, 10)).toEqual([{ label: 'HP', value: '10/10' }])
  })
})

describe('gauge', () => {
  test('current/max, an absent current empty, nothing without a max', () => {
    expect(gauge('Heat', 3, 9)).toEqual([{ label: 'Heat', value: '3/9' }])
    expect(gauge('Heat', null, 9)).toEqual([{ label: 'Heat', value: '0/9' }])
    expect(gauge('Heat', 3, null)).toEqual([])
  })
})
