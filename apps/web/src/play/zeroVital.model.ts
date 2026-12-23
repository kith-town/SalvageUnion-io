/**
 * A vital that reaches 0 says what happens next (r4 A5): a Mech at 0 SP rolls
 * on Critical Damage (a Bio-Chassis on its own Damage table), a Pilot at 0 HP
 * on Critical Injury. The change is written to the Feed (`recordPlayChange`),
 * and the table's strip leads with it, a "Roll Critical Injury" button that
 * rolls the table in the Tables section in one press (r5 A1, r7 A1;
 * `askPlayTable`, which `PlayTables` and the Cockpit hear), until that roll
 * lands or the unit rises. The roll lands on the Feed, its row marked in the
 * table; the unit's card names it, a press away from that row (`downResult`,
 * r6 A4), until its SP or HP rises.
 *
 * A unit at 0 is Down (`isDown`): every screen at the table marks it. Nothing
 * in the result is applied for the player (ADR-007): the press is theirs, and
 * what the result does is the table's to play. Outside Play, where no Tables
 * section is listening, a toast says what is due without the button.
 */

import { pilotCallsign } from 'game-domain/pilotLabel'
import { mechHasCondition } from 'game-domain/rules/crewStatus'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import { createElement, Fragment, useSyncExternalStore } from 'react'
import { damageTableName, overloadTableOf, resolveChassisRef } from 'salvageunion-reference/rules'
import { Button, toast } from '../components/index'
import {
  clearCriticalRolls,
  criticalRolledAt,
  forgetCriticalRolled,
  markCriticalRolled,
  onCriticalForgotten
} from '../lib/criticalRolls'
import { playCopy } from '../messages/play'
import { playActionsCopy } from '../messages/play-actions'
import type { TableEvent } from '../rooms/game/tableEvent'
import type { EntityLogRow } from '../rooms/ops'
import { noteLoss, tableLoss, withdrawLoss } from './partLoss.model'
import { onPlayRoll, recordPlayChange } from './playRolls.model'
import type { Notice } from './TableNoticeStack'
import { setScreenNotices } from './tableStripSlot.model'
import { CRITICAL_INJURY_TABLE } from './tables.model'

type TableListener = (name: string, ask: { roll: boolean }) => void

const listeners = new Set<TableListener>()

/** Hear a table asked for by name: the Tables section opens it, the Cockpit shows the section. */
export function onPlayTableAsked(listener: TableListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether a Play screen's roll tables are there to hear an ask. */
export function playTablesShown(): boolean {
  return listeners.size > 0
}

/** Ask Play to open a roll table by its name; with `roll`, to roll it too (the player's press). */
export function askPlayTable(name: string, roll = false): void {
  serving = null
  for (const listener of [...listeners]) listener(name, { roll })
}

/** Whether a vital stands at 0: a unit Down (r5 A1). An unset one reads full. */
export function isDown(current: number | null | undefined): boolean {
  return current === 0
}

/** What each Down unit's Critical roll came to, by unit id, until it rises (r5 A1). */
const results = new Map<string, DownResult>()
const resultWatchers = new Set<() => void>()
/** The unit whose Critical table the strip's press rolled, while its roll is awaited. */
let awaited: { unitId: string; table: string; toastId: string } | null = null

/** The loss each Down unit's Critical roll made, until it rises: its re-roll takes that back. */
const lost = new Map<string, number | null>()
/**
 * The Down unit whose card's result was pressed, until its table is rolled or
 * opened another way: that one roll is its re-roll. Any other roll there may be
 * for anyone (an NPC's), so it leaves the unit's result and loss as they are.
 */
let serving: { unitId: string; table: string } | null = null

/** Open a Down unit's result in its table, to read or to roll again for it. */
export function openDownResult(unitId: string, { table }: DownResult): void {
  askPlayTable(table)
  serving = { unitId, table }
}

/** A table chosen from the Tables section's lists is opened for no unit in particular. */
export function tablePicked(): void {
  serving = null
}

/** The viewer's own Down units on the strip, each until its Critical roll lands (r7 A1). */
const downs = new Map<string, Notice & { table: string; fell: number }>()

function showDue(): void {
  setScreenNotices(
    'down',
    [...downs.values()].map(({ table: _, fell: __, ...notice }) => notice)
  )
}

function clearDue(unitId: string): void {
  if (downs.delete(unitId)) showDue()
}

/** A kept Critical result: what the unit's card names, its table to open. */
export type DownResult = { table: string; text: string }

function keepResult(unitId: string, result: DownResult | null): void {
  if (result === null) results.delete(unitId)
  else results.set(unitId, result)
  for (const watch of resultWatchers) watch()
}

/** A row's name, never its whole text: "Core Damage: …" names "Core Damage" (r6 A4). */
function rowName(outcome: string | undefined): string | null {
  if (outcome === undefined) return null
  const colon = outcome.indexOf(': ')
  if (colon > 0) return outcome.slice(0, colon)
  return outcome.length <= 40 ? outcome : null
}

onPlayRoll(roll => {
  if (roll.rolls.length === 0) return
  const waiting = [...downs].filter(([, notice]) => notice.table === roll.tableName)
  const pressed = awaited?.table === roll.tableName ? awaited.unitId : undefined
  // Rolled again from the card of a unit still Down.
  const again =
    pressed === undefined && serving?.table === roll.tableName && lost.has(serving.unitId)
      ? serving.unitId
      : undefined
  // Else what it destroys is the unit's whose press rolled it, or the only one waiting's.
  const rolledFor =
    again === undefined
      ? (pressed ?? (waiting.length === 1 ? waiting[0]?.[0] : undefined))
      : undefined
  // A re-roll replaces the roll: what that one destroyed is not lost as well.
  const before = again === undefined ? null : lost.get(again)
  if (before) withdrawLoss(before)
  const unitId = rolledFor ?? again
  if (unitId !== undefined) {
    lost.set(unitId, noteLoss(unitId, tableLoss(roll.tableName, roll.rolls[0])))
  }
  if (again !== undefined) serving = null
  // With more than one waiting, a roll made for none of them leaves each its button.
  if (rolledFor !== undefined) {
    markCriticalRolled(rolledFor, downs.get(rolledFor)?.fell)
    clearDue(rolledFor)
  }
  const name = rowName(roll.outcome)
  const text = [roll.tableName, roll.rolls.join(', '), ...(name === null ? [] : [name])]
  const result = { table: roll.tableName, text: text.join(' · ') }
  if (again !== undefined) keepResult(again, result)
  if (awaited === null || roll.tableName !== awaited.table) return
  keepResult(awaited.unitId, result)
  // Rolled: the marked row is the result, and the toast has said its piece.
  toast.dismiss(awaited.toastId)
  awaited = null
})

/** The last Critical result rolled for a Down unit, by name, or null. */
export function downResult(unitId: string): string | null {
  return results.get(unitId)?.text ?? null
}

/** The kept result and its table, kept current. */
export function useDownResult(unitId: string | null): DownResult | null {
  const read = () => (unitId === null ? null : (results.get(unitId) ?? null))
  return useSyncExternalStore(
    watch => {
      resultWatchers.add(watch)
      return () => {
        resultWatchers.delete(watch)
      }
    },
    read,
    read
  )
}

/** Forget every kept result (tests). */
export function clearDownResults(): void {
  results.clear()
  lost.clear()
  serving = null
  awaited = null
  downs.clear()
  clearCriticalRolls()
  showDue()
  for (const watch of resultWatchers) watch()
}

/** The unit a vital belongs to, as far as the notice needs it. */
type ZeroUnit =
  | { kind: 'mech'; unit: Pick<Mech, 'id' | 'name' | 'chassisRef'> }
  | { kind: 'pilot'; unit: Pick<Pilot, 'id' | 'name' | 'callsign'> }

/** The unit of `kind` and `id` as a store holds it, for the notice; null for a crawler or a unit not held. */
export function zeroUnit(
  store: { get: (kind: 'pilot' | 'mech', id: string) => Pilot | Mech | null | undefined },
  kind: string,
  id: string
): ZeroUnit | null {
  if (kind !== 'pilot' && kind !== 'mech') return null
  const unit = store.get(kind, id)
  if (!unit) return null
  return kind === 'mech' ? { kind, unit: unit as Mech } : { kind, unit: unit as Pilot }
}

/** The table a vital at 0 rolls on, and the vital's name; null for any other field. */
export function zeroVitalTable(
  at: ZeroUnit,
  field: string
): { label: string; table: string } | null {
  if (at.kind === 'mech' && field === 'currentSP')
    return {
      label: 'SP',
      table: damageTableName(overloadTableOf(resolveChassisRef(at.unit.chassisRef)))
    }
  if (at.kind === 'pilot' && field === 'currentHP')
    return { label: 'HP', table: CRITICAL_INJURY_TABLE }
  return null
}

const toastId = (unitId: string, field: string) => `zero:${unitId}:${field}`

/** A unit above 0, wherever it was healed: its notice, its result and its roll are over. */
export function unitRisen(at: ZeroUnit | null, field: string): void {
  if (at === null) return
  const { id } = at.unit
  toast.dismiss(toastId(id, field))
  forgetCriticalRolled(id)
}

// Healed on its sheet too: the last fall's notice and result go with its roll.
onCriticalForgotten(unitId => {
  clearDue(unitId)
  lost.delete(unitId)
  if (results.has(unitId)) keepResult(unitId, null)
})

/**
 * Say a vital has just reached 0: the Feed line, and the toast with its
 * button. A change that does not end at 0, or started there, says nothing.
 */
export function zeroVitalNotice(
  at: ZeroUnit | null,
  field: string,
  from: number,
  to: number
): void {
  const due = at === null ? null : zeroVitalTable(at, field)
  if (at === null || due === null) return
  const id = toastId(at.unit.id, field)
  if (to !== 0 || from <= 0) {
    // Undone, or healed: the notice has nothing left to say, nor the result kept.
    if (to > 0) unitRisen(at, field)
    return
  }
  forgetCriticalRolled(at.unit.id)
  const name = unitName(at)
  recordPlayChange(playCopy('reachedZeroFeed', { name, label: due.label, from, table: due.table }))
  const title = playCopy('reachedZero', { name, label: due.label, table: due.table })
  if (listeners.size === 0) {
    toast(title, { id, duration: 20000 })
    return
  }
  // On Play it leads the strip, never a toast that leaves on its own (r7 A1).
  dueNotice(at.unit.id, id, title, due.table, Date.now())
}

const unitName = (at: ZeroUnit): string =>
  at.kind === 'pilot' ? pilotCallsign(at.unit) : at.unit.name

/** The server may stamp a fall and a browser its roll: their clocks differ by about this much. */
const CLOCK_SLACK_MS = 5_000

const latest = (stamps: readonly { ts: number }[]) => Math.max(0, ...stamps.map(s => s.ts))

/** What says whether a Down unit's Critical roll was made. */
export type OwedEvidence = {
  /** The unit's own Change Log, which holds every fall, wherever it was written. */
  log: readonly Pick<EntityLogRow, 'ts' | 'field' | 'state'>[]
  /** The table's events, whose rolls are signed by their Pilot, whoever fell. */
  events: readonly Pick<TableEvent, 'ts' | 'kind' | 'text'>[]
  /** The Pilot who rolls for this unit, as their rolls are signed. */
  roller: string
}

/**
 * The viewer's unit as its Play opens (a reload, another device), or as its
 * vital meets 0 elsewhere: the strip asks for its Critical roll,
 * unless one was made since the vital last changed, as this browser saw or the
 * table's events hold. The player may also say it was made.
 */
export function owedCriticalNotice(
  at: ZeroUnit | null,
  field: string,
  current: number | null | undefined,
  { log, events, roller }: OwedEvidence
): void {
  const due = at === null ? null : zeroVitalTable(at, field)
  if (at === null || due === null || !isDown(current)) return
  const { id } = at.unit
  const rolled = latest(
    events.filter(
      e =>
        e.kind === 'roll' &&
        e.text.startsWith(`${roller} · `) &&
        e.text.split(' · ').includes(due.table)
    )
  )
  const asked = downs.get(id)
  // Its last fall: as its log has it, or as this screen saw it before the log did.
  const fell = Math.max(
    latest(log.filter(row => row.field === field && row.state === 'applied')),
    asked?.fell ?? 0
  )
  if (asked !== undefined) {
    // Rolled on another screen.
    if (rolled > 0 && rolled + CLOCK_SLACK_MS >= fell) clearDue(id)
    // The log may stamp the fall later than this screen's clock did: its roll is marked after both.
    else asked.fell = fell
    return
  }
  const made = Math.max(rolled, criticalRolledAt(id) ?? 0)
  if (made > 0 && made + CLOCK_SLACK_MS >= fell) return
  // The result kept, if any, was an earlier fall's.
  if (results.has(id)) keepResult(id, null)
  const title = playCopy('reachedZero', { name: unitName(at), label: due.label, table: due.table })
  dueNotice(id, toastId(id, field), title, due.table, fell, () => {
    markCriticalRolled(id, downs.get(id)?.fell ?? fell)
    clearDue(id)
  })
}

/** The viewer's unit Down, on the strip until its roll lands (r7 A1). */
function dueNotice(
  unitId: string,
  key: string,
  title: string,
  table: string,
  /** When it fell, as far as is known; 0 for not. */
  fell: number,
  /** The player says the roll was made: offered where this screen did not see the fall. */
  onRolled?: () => void
): void {
  // The next roll on its table is its own, not a re-roll of one before it.
  if (serving?.table === table) serving = null
  const roll = () => {
    awaited = { unitId, table, toastId: key }
    // One press rolls it (r5 A1): the press is the player's own.
    askPlayTable(table, true)
  }
  const rollIt = createElement(
    Button,
    { variant: 'primary', size: 'compact', onClick: roll },
    playCopy('rollTable', { table })
  )
  downs.set(unitId, {
    key,
    kind: 'down',
    rank: 'down',
    ts: Date.now(),
    title,
    actions:
      onRolled === undefined
        ? rollIt
        : createElement(
            Fragment,
            null,
            rollIt,
            createElement(
              Button,
              {
                size: 'compact',
                'aria-label': playActionsCopy('alreadyRolled2', { table }),
                onClick: onRolled
              },
              playActionsCopy('alreadyRolled')
            )
          ),
    sig: `down:${key}:${title}`,
    table,
    fell
  })
  showDue()
}

/** Whether the mech can act at all: not Down, Destroyed, nor Shut down, which "cannot be used in any way". */
export function mechCanAct(mech: Mech): boolean {
  return !(
    isDown(mech.currentSP) ||
    mechHasCondition(mech, 'Shutdown') ||
    mechHasCondition(mech, 'Destroyed')
  )
}
