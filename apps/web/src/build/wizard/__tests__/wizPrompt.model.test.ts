/** Where what a step asks for lands on the screen. */
import { describe, expect, test } from 'bun:test'
import { scrollBlockFor } from '../wizPrompt.model'

describe('scrollBlockFor', () => {
  test('a target too tall to centre opens on its top, not its middle', () => {
    expect(scrollBlockFor(1200, 844)).toBe('start')
    expect(scrollBlockFor(600, 844)).toBe('start')
  })

  test('a short one is centred', () => {
    expect(scrollBlockFor(250, 844)).toBe('center')
  })
})
