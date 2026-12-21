import { expect, test } from 'bun:test'
import { declaration } from '../lib/cssDeclarations'

test('a bare number is a value wherever its property ends', () => {
  const found = (line: string) => line.match(declaration('gap', 'gap')) !== null
  for (const line of [
    'gap: 13,',
    '{ gap: 13 }',
    'gap: 13',
    'gap: 13 // tight',
    'gap: 13 /* x */'
  ]) {
    expect(found(`  ${line}`), line).toBe(true)
  }
})
