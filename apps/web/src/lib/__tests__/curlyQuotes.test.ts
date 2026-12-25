import { describe, expect, test } from 'bun:test'
import { curlyQuotes } from '../curlyQuotes'

describe('curlyQuotes', () => {
  test('turns the quotes round a nickname', () => {
    expect(curlyQuotes("#430 'Tenacity'")).toBe('#430 ‘Tenacity’')
    expect(curlyQuotes("Cara 'Blaze' Voss")).toBe('Cara ‘Blaze’ Voss')
    expect(curlyQuotes('"Mazona"')).toBe('“Mazona”')
    expect(curlyQuotes("'Devil's Own'")).toBe("‘Devil's Own’")
  })

  test('leaves an apostrophe, a lone quote and curly quotes as typed', () => {
    for (const name of [
      "The 'Rock 'n' Roll'",
      "'Til Dawn's Riders' Den",
      "Rust's End",
      "O'Hara",
      "Dogs' Home",
      '5" Gun',
      '“Mazona”'
    ]) {
      expect(curlyQuotes(name)).toBe(name)
    }
  })
})
