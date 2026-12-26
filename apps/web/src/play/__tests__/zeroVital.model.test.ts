import { expect, test } from 'bun:test'
import { isDown } from '../zeroVital.model'

test('Down is a vital at 0; an unset one reads full', () => {
  expect(isDown(0)).toBe(true)
  expect(isDown(3)).toBe(false)
  expect(isDown(null)).toBe(false)
  expect(isDown(undefined)).toBe(false)
})
