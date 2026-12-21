/**
 * Complete, schema-conforming entity fixtures for tests.
 *
 * Each factory fills every required field with an inert default so a test can
 * state only what it cares about (`mechFixture({ id: 'm1', name: 'Rig' })`)
 * and still hand components a real `Mech`/`Pilot`/`Crawler` — no
 * through-`unknown` casts from partial literals.
 */

import { linkEnds } from 'game-domain/links/linkRules'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { Npc } from 'game-domain/schemas/npc'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { CrewSlot, SoftLink } from 'game-domain/schemas/softLink'

/**
 * The one frozen instant every test fixture is stamped with.
 *
 * Exported because plenty of tests hand-build an entity literal rather than
 * calling a factory, and those must not reach for `new Date().toISOString()`.
 * A live clock in a fixture is a needless variable: it makes two entities
 * built microseconds apart differ, it makes snapshot-shaped assertions
 * unstable, and it hides genuine "did this write bump `updatedAt`?" bugs
 * behind a value that was never pinned in the first place. If a test needs a
 * *distinct* timestamp, pass one explicitly via overrides.
 */
export const FIXTURE_NOW = '2026-01-01T00:00:00.000Z'

export function pilotFixture(overrides: Partial<Pilot> & { id: string }): Pilot {
  return {
    schemaVersion: 1,
    name: 'Fixture Pilot',
    // A pilot is listed by its callsign (`pilotLabel`). The fixture's
    // callsign repeats its name, as a Starter Set pilot's does, so a test that
    // names its pilot finds it by that name; one about the label sets both.
    callsign: overrides.name ?? 'Fixture Pilot',
    classRef: 'scavenger',
    abilities: [],
    equipment: [],
    motto: '',
    keepsake: '',
    appearance: '',
    background: '',
    conditions: [],
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

export function mechFixture(overrides: Partial<Mech> & { id: string }): Mech {
  return {
    schemaVersion: 1,
    name: 'Fixture Mech',
    chassisRef: 'fixture-chassis',
    systems: [],
    modules: [],
    cargoLots: [],
    conditions: [],
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

export function crawlerFixture(overrides: Partial<Crawler> & { id: string }): Crawler {
  return {
    schemaVersion: 1,
    name: 'Fixture Crawler',
    techLevel: 1,
    systems: [],
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

/** A built NPC (ADR-044): a Veteran-shaped stat block with no identity beyond a name. */
export function npcFixture(overrides: Partial<Npc> & { id: string }): Npc {
  return {
    schemaVersion: 1,
    name: 'Sergeant Kessler',
    hitPoints: 9,
    damageType: 'HP',
    actions: [],
    traits: [],
    gameId: null,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides
  }
}

/**
 * A soft link of `type` from `fromId` to `toId`; the link type fixes both end
 * types. An `npc-to-crawler` link takes its crew slot (the Med Bay by default).
 */
export function softLinkFixture(
  type: SoftLink['type'],
  fromId: string,
  toId: string,
  id = `link-${fromId}-${toId}`,
  slot: CrewSlot = { kind: 'bay', bayRef: 'med-bay' }
): SoftLink {
  const { from: fromType, to: toType } = linkEnds(type)
  return {
    id,
    from: { type: fromType, id: fromId },
    to: { type: toType, id: toId },
    type,
    ...(type === 'npc-to-crawler' ? { slot } : {}),
    createdAt: FIXTURE_NOW
  }
}
