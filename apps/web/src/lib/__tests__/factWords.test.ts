import { describe, expect, test } from 'bun:test'
import { damageWords, rangeWords } from '../factWords'

describe('a fact as a sentence says it', () => {
  test('the band comes before "Range"', () => {
    expect(rangeWords('Close')).toBe('Close Range')
    expect(rangeWords(['Close', 'Long'])).toBe('Close or Long Range')
    expect(rangeWords('Close / Medium / Long')).toBe('Close, Medium or Long Range')
  })

  test('damage says what it is', () => {
    expect(damageWords('4 SP')).toBe('4 SP damage')
  })
})
