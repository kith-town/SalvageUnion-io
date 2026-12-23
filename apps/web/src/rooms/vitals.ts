import type { MechDerived, PilotDerived, SheetVitals } from 'game-domain/botWire'
import type { CrewUnit } from 'game-domain/rules/crewVitals'
import { crewDeriver } from 'game-domain/rules/crewVitals'
import { SalvageUnionReference } from 'salvageunion-reference'
import { resolveChassisRef } from 'salvageunion-reference/rules'
import type { GameStore, UnitRow } from './game/store'
import { unitName } from './game/units'
import { seatOf } from './seats'

/**
 * The reference data the rooms' rules read: the crew's derivation, and the
 * Downtime guide's steps (`game-domain/rules/downtime`). A room loads it
 * before its first answer.
 */
export function loadCrewReference(): Promise<void> {
  return SalvageUnionReference.preload(['abilities', 'chassis', 'guides', 'modules', 'systems'])
}

/** The derivation over the room's pilots, crawlers, links and seats (a Game's, or a Shelf's solo ones). */
function deriverOf(store: GameStore) {
  return crewDeriver({
    pilots: store.units('pilot').map(crewUnit),
    crawlers: store.units('crawler').map(crewUnit),
    links: store.links(),
    seats: store.rows('select * from seats').map(seatOf)
  })
}

/**
 * One unit's derived vitals, over the room it lives in. Null for a crawler or
 * an NPC, which are not crew, and for a unit the room does not hold.
 */
export async function unitVitals(store: GameStore, unitId: string): Promise<SheetVitals | null> {
  const unit = store.unit(unitId)
  if (unit === null || (unit.kind !== 'pilot' && unit.kind !== 'mech')) return null
  await loadCrewReference()
  const derive = deriverOf(store)
  return unit.kind === 'pilot'
    ? { kind: 'pilot', ...derive.derivePilot(crewUnit(unit)) }
    : { kind: 'mech', ...derive.deriveMech(crewUnit(unit)) }
}

/** Whether a pilot is dead; one whose body does not derive is not. Sync, as {@link unsetVital}. */
export function pilotIsDead(store: GameStore, pilot: UnitRow): boolean {
  try {
    return deriverOf(store).derivePilot(crewUnit(pilot)).status.dead
  } catch {
    return false
  }
}

/**
 * What a vital reads before it was ever written (the table's events say
 * "from"): a pool starts at its derived maximum, Heat at 0. Null for a unit
 * that is no pilot or mech, or whose body does not derive. Sync: the room has
 * loaded the reference (`loadCrewReference`).
 */
export function unsetVital(store: GameStore, unitId: string, field: string): number | null {
  const unit = store.unit(unitId)
  if (unit === null) return null
  if (field === 'currentHeat') return unit.kind === 'mech' ? 0 : null
  try {
    const derive = deriverOf(store)
    if (unit.kind === 'pilot') {
      const { maxHP, maxAP } = derive.derivePilot(crewUnit(unit))
      return field === 'currentHP' ? maxHP : field === 'currentAP' ? maxAP : null
    }
    if (unit.kind === 'mech') {
      const { maxSP, maxEP } = derive.deriveMech(crewUnit(unit))
      return field === 'currentSP' ? maxSP : field === 'currentEP' ? maxEP : null
    }
  } catch {
    // A body the rules cannot read: the line says where it went, not from where.
  }
  return null
}

/** Who a crewmate is and whose: the ids a sheet is reached by, and its holder's name. */
type CrewRow = {
  _id: string
  appId: string
  linkId: string
  ownerId: string | null
  ownerName: string | null
  name: string
}

/** Every crewmate's vitals, as `crew.vitals` answered them but the viewer (the reader's own id). */
export type CrewVitals = {
  pilots: (CrewRow &
    PilotDerived & {
      currentHP: number | null
      currentAP: number | null
      boarded: boolean
      mechId: string | null
      /** The conditions on its sheet (Prone); absent from a room not yet on this version. */
      conditions?: string[]
    })[]
  mechs: (CrewRow &
    MechDerived & {
      currentSP: number | null
      currentEP: number | null
      currentHeat: number | null
      /** Its chassis's Tech Level; null for a chassis the reference does not hold. */
      techLevel?: number | null
      conditions?: string[]
    })[]
}

/**
 * The crew's vitals in a Game room, for every member alike (ADR-038 §4):
 * what a crewmate reads at a glance, derived with the rules the client
 * uses. The reference data must be loaded (`loadCrewReference`).
 */
export function crewVitals(store: GameStore): CrewVitals {
  const { seatOf: seats, mechOfPilot, derivePilot, deriveMech } = deriverOf(store)
  const row = (unit: UnitRow, fallback: string): CrewRow => ({
    _id: unit.id,
    appId: unit.id,
    linkId: unit.id,
    ownerId: unit.ownerId,
    ownerName: unit.ownerId === null ? null : (store.member(unit.ownerId)?.displayName ?? null),
    name: unitName(unit) ?? fallback
  })
  return {
    pilots: store.units('pilot').map(p => {
      const seat = seats.get(p.id)
      const boarded = seat?.mount.kind === 'boarded' ? seat.mount.mechId : null
      return {
        ...row(p, 'Pilot'),
        currentHP: num(p.body.currentHP),
        currentAP: num(p.body.currentAP),
        boarded: boarded !== null,
        conditions: words(p.body.conditions),
        mechId: boarded ?? mechOfPilot.get(p.id) ?? null,
        ...derivePilot(crewUnit(p))
      }
    }),
    mechs: store.units('mech').map(m => ({
      ...row(m, 'Mech'),
      currentSP: num(m.body.currentSP),
      currentEP: num(m.body.currentEP),
      currentHeat: num(m.body.currentHeat),
      conditions: words(m.body.conditions),
      techLevel: chassisTechLevel(m.body.chassisRef),
      ...deriveMech(crewUnit(m))
    }))
  }
}

function chassisTechLevel(chassisRef: unknown): number | null {
  if (typeof chassisRef !== 'string' || chassisRef === '') return null
  return num((resolveChassisRef(chassisRef) as { techLevel?: unknown } | null)?.techLevel)
}

function words(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((w): w is string => typeof w === 'string') : []
}

function num(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function crewUnit(unit: UnitRow): CrewUnit {
  return { id: unit.id, body: unit.body }
}
