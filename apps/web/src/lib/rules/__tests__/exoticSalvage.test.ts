/**
 * Unit tests for exoticSalvage.ts: trading and processing
 * Bio-Salvage, Chimerium and Meld Nanites (Core Book p.275, p.288; We Were
 * Here First! pp.9-10, p.61; False Flag p.66).
 */
import { describe, expect, it } from 'bun:test'
import { addToExotic, exoticBucket, hasExotic, tradeExotic } from '../exoticSalvage'

describe('buckets', () => {
  it('reads an absent resource as 0 and floors a spend at 0', () => {
    expect(exoticBucket({}, 'bio')).toBe(0)
    expect(addToExotic({ bio: 2 }, 'bio', -5)).toEqual({ bio: 0 })
    expect(hasExotic({ tl1: 4 })).toBe(false)
    expect(hasExotic({ chimerium: 1 })).toBe(true)
  })
})

describe('tradeExotic', () => {
  it('trades Bio-Salvage and Inert Meld Nanites for Tech 1 Scrap, one each', () => {
    expect(tradeExotic({ bio: 3, tl1: 1 }, 'bio', 2)).toEqual({
      pool: { bio: 1, tl1: 3 },
      tl: 1,
      scrap: 2
    })
    expect(tradeExotic({ inertNanites: 1 }, 'inertNanites', 1)?.pool).toEqual({
      inertNanites: 0,
      tl1: 1
    })
  })

  it('trades Chimerium and Active Meld Nanites as Tech 6 Scrap', () => {
    expect(tradeExotic({ chimerium: 2 }, 'chimerium', 2)?.pool).toEqual({ chimerium: 0, tl6: 2 })
    expect(tradeExotic({ activeNanites: 1 }, 'activeNanites', 1)?.tl).toBe(6)
  })

  it('refuses a short bucket or a count that is not a positive whole number', () => {
    expect(tradeExotic({ bio: 1 }, 'bio', 2)).toBeNull()
    expect(tradeExotic({ bio: 1 }, 'bio', 0)).toBeNull()
    expect(tradeExotic({ bio: 3 }, 'bio', 1.5)).toBeNull()
  })
})
