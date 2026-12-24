import { describe, expect, test } from 'bun:test'
import { nicknamed } from '../sheetDress.model'

describe('nicknamed', () => {
  test('a name that closes on a nickname in quotes is cut in two', () => {
    expect(nicknamed("Crawler #430 'Tenacity'")).toEqual({
      name: 'Crawler #430',
      nickname: 'Tenacity'
    })
    expect(nicknamed('Crawler #430 “Tenacity”')?.nickname).toBe('Tenacity')
  })

  test('quotes that do not pair, and a name all in quotes, are left whole', () => {
    expect(nicknamed("Iron 'Horse”")).toBeNull()
    expect(nicknamed('“Mazona”')).toBeNull()
  })
})
