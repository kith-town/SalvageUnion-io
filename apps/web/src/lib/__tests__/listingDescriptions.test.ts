import { describe, expect, test } from 'bun:test'
import { buildChapters } from '../chapters'
import { chapterDescription, listingDescription } from '../listingDescriptions'
import { getSchemaStaticPaths } from '../staticPaths'

describe('every list and chapter says what it is', () => {
  const said = [
    ...getSchemaStaticPaths().map(({ params }) => listingDescription(params.schemaId)),
    ...buildChapters().map(({ id }) => chapterDescription(id))
  ]

  test('in a sentence of its own', () => {
    expect(new Set(said).size).toBe(said.length)
    for (const sentence of said) expect(sentence).toMatch(/^[A-Z].*\.$/)
  })

  test('short enough for a search result to print whole', () => {
    for (const sentence of said) expect(sentence.length).toBeLessThanOrEqual(155)
  })

  test('a list nobody described fails the build', () => {
    expect(() => listingDescription('nothing')).toThrow('No description')
  })
})
