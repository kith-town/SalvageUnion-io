/** The Trading Bay's tables and prices, by crawler type (Core Book pp.216-217, p.223). */
import { describe, expect, it } from 'bun:test'
import type { Roll } from 'salvageunion-reference/rules'
import {
  performTradingRoll,
  researchCraftTl,
  tradePrice,
  tradingAvailability,
  tradingSourceTl
} from '../tradingBay'

/** Returns a Roll that yields the given values in order, ignoring `sides`. */
function seqRoll(...values: number[]): Roll {
  let i = 0
  return () => values[i++] ?? values.at(-1) ?? 1
}

describe('tradingAvailability', () => {
  it('maps every d20 band per the Trading Bay Table', () => {
    expect(tradingAvailability(1)).toBe('nothing')
    expect(tradingAvailability(2)).toBe('module')
    expect(tradingAvailability(5)).toBe('module')
    expect(tradingAvailability(6)).toBe('system')
    expect(tradingAvailability(10)).toBe('system')
    expect(tradingAvailability(11)).toBe('system-and-module')
    expect(tradingAvailability(19)).toBe('system-and-module')
    expect(tradingAvailability(20)).toBe('chassis')
  })
})

describe('the Trade Caravan’s Improved Trading Bay (p.217)', () => {
  it('has its own bands', () => {
    const at = (roll: number) => tradingAvailability(roll, 'trade-caravan')
    expect([2, 5].map(at)).toEqual(['system-and-module', 'system-and-module'])
    expect([6, 10].map(at)).toEqual(['chassis-and-module', 'chassis-and-module'])
    expect([11, 19].map(at)).toEqual(['chassis-and-system', 'chassis-and-system'])
    expect(at(20)).toBe('chassis-system-and-module')
  })

  it('rolls a first 1 again, once, as a roll of its own; other types do not', async () => {
    const asked: string[] = []
    const roll = (typeRef: string, ...values: number[]) => {
      const die = seqRoll(...values)
      asked.length = 0
      return performTradingRoll({
        crawlerTl: 2,
        typeRef,
        rollOn: async table => {
          asked.push(table)
          return die
        }
      })
    }
    expect(await roll('trade-caravan', 1, 7)).toMatchObject({
      roll: 7,
      rerolled: true,
      availability: 'chassis-and-module'
    })
    expect(asked).toHaveLength(2)
    expect((await roll('trade-caravan', 1, 1)).availability).toBe('nothing')
    expect(await roll('battle', 1, 7)).toEqual({ roll: 1, availability: 'nothing', sourceTl: 3 })
  })

  it('takes the Savvy Trader’s 1 Scrap off, to a minimum of one', () => {
    expect(tradePrice(5, 'trade-caravan')).toBe(4)
    expect(tradePrice(1, 'trade-caravan')).toBe(1)
    expect(tradePrice(5, 'battle')).toBe(5)
    expect(tradePrice(5, undefined)).toBe(5)
  })
})

describe('researchCraftTl (p.216)', () => {
  it('is one above an Engineering crawler, and none for the rest or at Tech 6', () => {
    expect(researchCraftTl(2, 'engineering')).toBe(3)
    expect(researchCraftTl(6, 'engineering')).toBeNull()
    expect(researchCraftTl(2, 'battle')).toBeNull()
    expect(researchCraftTl(2, undefined)).toBeNull()
  })
})

describe('tradingSourceTl', () => {
  it('is one Tech Level above the crawler, capped at 6', () => {
    expect(tradingSourceTl(1)).toBe(2)
    expect(tradingSourceTl(5)).toBe(6)
    expect(tradingSourceTl(6)).toBe(6)
  })
})

describe('performTradingRoll', () => {
  it('bundles the roll, its band, and the source TL', async () => {
    const result = await performTradingRoll({ crawlerTl: 2, rollOn: async () => seqRoll(20) })
    expect(result).toEqual({ roll: 20, availability: 'chassis', sourceTl: 3 })
  })
})
