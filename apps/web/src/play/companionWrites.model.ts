/**
 * Play's writes to a companion (play.md §4): its numbers are an entry of its
 * host's `partners`, one field of the record, so a write made from an array
 * read before the last one landed would put the last one back. Each waits for
 * the host's earlier companion write and reads the host again.
 */

import type { PartnerInstance } from 'game-domain/schemas/partner'
import { changeUndoToast } from '../lib/changeUndoToast'
import { replacePartner } from '../lib/partnerLookup'
import { inPartnerTurn } from '../lib/partnerTurn'
import { runWrite } from '../lib/runWrite'
import type { ChangeMeta } from '../replica/provenance'
import { PLAY_TXN, PLAY_UNDO } from '../replica/provenance'
import type { PlayStore } from './play.model'
import { headTo, steppedVital, vitalNow, vitalSettled } from './vitalWrites.model'

/** A companion, and the unit whose record holds it. */
export type CompanionAt = { id: string; host: { kind: 'pilot' | 'mech'; id: string } }

/** The vitals a companion steps in Play. */
const VITALS = ['currentSP', 'currentEP', 'currentHeat'] as const
export type CompanionVital = (typeof VITALS)[number]

/** Where a companion's vital stands before the next write: where it is heading, else `shown`. */
export const companionVitalNow = (id: string, field: CompanionVital, shown: number): number =>
  vitalNow(`${id}:${field}`, shown)

/**
 * Set a companion's fields on its host as it is once the earlier writes have
 * landed. Each vital it sets reads as heading there until then, so a press or
 * an action made meanwhile counts from it.
 */
export function writeCompanion(
  store: () => PlayStore,
  { id, host }: CompanionAt,
  fields: Partial<PartnerInstance>,
  meta: ChangeMeta
): Promise<unknown> {
  const write = (): Promise<unknown> => {
    const now = store().get(host.kind, host.id)
    if (now === null) return Promise.resolve()
    return store().update(
      host.kind,
      host.id,
      { partners: replacePartner(now.partners, id, fields) },
      meta
    )
  }
  const heads = VITALS.flatMap(field => {
    const value = fields[field]
    if (value === undefined) return []
    const key = `${id}:${field}`
    headTo(key, value)
    return [key]
  })
  const run = inPartnerTurn(host.id, write)
  const done = () => heads.forEach(vitalSettled)
  run.then(done, done)
  return run
}

/**
 * A companion's vital as its gauge writes it, one press one write, saying
 * itself with Undo as a unit box's does (`PlayUnits`).
 */
export function companionVital(
  store: () => PlayStore,
  at: CompanionAt,
  field: CompanionVital,
  { shown, max, label }: { shown: number; max: number; label: string }
): (next: number, note?: string) => void {
  return (next, note) => {
    const from = companionVitalNow(at.id, field, shown)
    const to = steppedVital(`${at.id}:${field}`, shown, next, max)
    runWrite(() => writeCompanion(store, at, { [field]: to }, PLAY_TXN))
    changeUndoToast({
      // Its host's row holds it, in `partners`: a refused write takes the line down.
      id: `${at.host.kind}:${at.host.id}:partners:${at.id}:${field}`,
      label,
      from,
      to,
      ...(note === undefined ? {} : { did: note }),
      undo: value => runWrite(() => writeCompanion(store, at, { [field]: value }, PLAY_UNDO))
    })
  }
}
