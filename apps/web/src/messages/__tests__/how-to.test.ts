import { expect, test } from 'bun:test'
import { howToProblems } from 'kithtown/core/how-to'
import { HOW_TO } from '../how-to'

test('How to use has a page for every topic, and links only to topics it has', () => {
  expect(howToProblems(HOW_TO)).toEqual([])
})
