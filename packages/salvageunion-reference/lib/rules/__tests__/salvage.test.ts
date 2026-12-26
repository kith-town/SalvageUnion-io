/**
 * Area Salvage rule tests.
 *
 * Core Book pp. 244–248. Each test passes its d20, so none is random.
 */

import { describe, expect, test } from 'bun:test'
import { halfSalvageValue } from '../salvage'

// ---------------------------------------------------------------------------
// areaSalvageBand — band boundaries (Area Salvage table, p.248)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// areaSalvageResult — scrap quantities + jackpot choice
// ---------------------------------------------------------------------------

describe('Mech Salvage (p.248)', () => {
  test('the 2–5 band pays half the Chassis Salvage Value, at least 1', () => {
    expect(halfSalvageValue(7)).toBe(3)
    expect(halfSalvageValue(8)).toBe(4)
    expect(halfSalvageValue(1)).toBe(1)
    expect(halfSalvageValue(0)).toBe(1)
  })
})
