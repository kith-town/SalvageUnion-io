import { describe, expect, test } from 'bun:test'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { gamePilots } from '../play.model'

describe('the landing’s pilots', () => {
  const rook = pilotFixture({ id: 'p-rook', name: 'Rook', gameId: 'g1' })
  const wren = pilotFixture({ id: 'p-wren', name: 'Wren', gameId: null })
  const kite = pilotFixture({ id: 'p-kite', name: 'Kite', gameId: null })
  test('a Campaign’s Play doors are your pilots in that Campaign alone', () => {
    expect(gamePilots([rook, wren, kite], 'g1').map(p => p.id)).toEqual(['p-rook'])
    expect(gamePilots([rook, wren, kite], 'g2')).toEqual([])
  })
})
