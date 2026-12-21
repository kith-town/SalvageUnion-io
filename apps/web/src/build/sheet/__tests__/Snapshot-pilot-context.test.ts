/**
 * A frozen read-only sheet shows a LIVE INSTANCE, so it must carry the context
 * that instance's numbers depend on (ADR-029). It began as the snapshot
 * payload's `context.pilotAbilities`; snapshots are retired (ADR-036), and the
 * public sheet now has the same refs resolved server-side
 * (`rooms/publish.ts`).
 *
 * Beefcake is a pilot ability that raises the piloted mech's Max SP and Cargo.
 * A mech shown without the pilot's ability refs would read LOWER for a viewer
 * than the same mech on its owner's sheet.
 *
 * Contrast a mech PATTERN: a stateless build template with no pilot and no live
 * instance. Patterns are shared context-free and never go through this flow.
 */

import { describe, expect, test } from 'bun:test'
import {
  abilityContributions,
  mechMaxSPParts,
  sumContributions
} from 'salvageunion-reference/rules'

describe('frozen-sheet pilot context', () => {
  test('a mech derives the SAME max SP with the pilot context as on the live sheet', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { structurePoints: 20 }
    const piloting = { abilities: ['beefcake'], techLevel: 4 }

    const ownersSheet = mechMaxSPParts(mech, chassis, piloting).total
    // The viewer reconstructs the same context from the payload's `context`.
    const viewer = mechMaxSPParts(mech, chassis, { abilities: ['beefcake'], techLevel: 4 }).total

    expect(viewer).toBe(ownersSheet)
    expect(viewer).toBe(27)
  })

  test('dropping the context is exactly the under-count this guards against', () => {
    const mech = { chassisRef: 'no-such-chassis' }
    const chassis = { structurePoints: 20 }
    const withPilot = mechMaxSPParts(mech, chassis, { abilities: ['beefcake'], techLevel: 4 }).total
    const without = mechMaxSPParts(mech, chassis).total
    expect(withPilot - without).toBe(
      sumContributions(abilityContributions(['beefcake'], 'pilotedMech', 'structurePoints', 4))
    )
    expect(without).toBeLessThan(withPilot)
  })
})
