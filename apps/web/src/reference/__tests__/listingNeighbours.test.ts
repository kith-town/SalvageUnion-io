import { describe, expect, it } from 'bun:test'
import { SalvageUnionReference } from 'salvageunion-reference'
import '../../lib/gameData'
import { listingNeighbours } from '../listingNeighbours'

const names = (schemaId: string, name: string) => {
  const item = SalvageUnionReference.findAllIn(schemaId as 'chassis', e => e.name === name)[0]
  if (!item) throw new Error(`no ${name}`)
  return listingNeighbours(schemaId, item).map(n => n.entities.map(e => e.name))
}

describe('listingNeighbours', () => {
  it('reads the listing’s order: its groups, then its entries', () => {
    expect(names('chassis', 'Mule')).toEqual([[], ['Mazona']])
    expect(names('chassis', 'Mazona')).toEqual([['Mule'], ['Scrapper']])
  })

  it('an entry its listing leaves out has none', () => {
    expect(listingNeighbours('chassis', { id: 'not-listed' })).toEqual([])
  })
})
