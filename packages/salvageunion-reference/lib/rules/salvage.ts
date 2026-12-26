/**
 * Salvage rules (Core Book pp.244-248). Pure: no React, no store, no
 * randomness.
 */

/**
 * Half a Salvage Value, rounded down, at least 1: the Mech Salvage 2–5 band's
 * Scrap (p.248) and a field repair's cost (p.221, p.233).
 */
export function halfSalvageValue(salvageValue: number): number {
  return Math.max(1, Math.floor(Math.max(0, salvageValue) / 2))
}
