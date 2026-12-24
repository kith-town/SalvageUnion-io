import { describe, expect, test } from 'bun:test'
import { gameRowModel, hangarRowModel } from '../containerRow.model'

/** A container as a Compact: a Game (ruleset §1.9) and the Builder a unit moves back to. */

describe('a Campaign’s Compact', () => {
  test('is titled by the Campaign, in the crawler’s tone, and links nowhere by itself', () => {
    const model = gameRowModel('The Rust Belt Run')
    expect(model.title).toBe('The Rust Belt Run')
    expect(model.tone).toBe('crawler')
    expect(model.ref.synthetic).toBe(true)
    expect(model.facts).toEqual([])
  })
})

describe('the Builder’s Compact', () => {
  test('is titled as its list names it, in Shelves ink', () => {
    const model = hangarRowModel('Not in a Campaign')
    expect(model.title).toBe('Not in a Campaign')
    expect(model.tone).toBe('ink')
    expect(model.kind.stamp).toBe('Builder')
    expect(model.ref.synthetic).toBe(true)
  })
})
