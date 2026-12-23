import { describe, expect, test } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import { artists, illustratorsOf } from '../illustrators'

describe('the books’ illustrators', () => {
  test('every book has its illustrators', () => {
    const without = SalvageUnionReference.Sources.all()
      .map(book => book.name)
      .filter(name => illustratorsOf(name).length === 0)
    expect(without).toEqual([])
  })

  test('each artist is listed once, with every book that credits them', () => {
    const list = artists()
    expect(new Set(list.map(artist => artist.name)).size).toBe(list.length)
    for (const { name, books } of list) {
      for (const book of SalvageUnionReference.Sources.all()) {
        expect(books.includes(book)).toBe(illustratorsOf(book.name).includes(name))
      }
    }
  })
})
