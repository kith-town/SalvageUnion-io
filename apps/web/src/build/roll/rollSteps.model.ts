/**
 * The steps of a sheet's Roll, and what this sheet's Undo and Redo do to them.
 * A result names the changes it made by their ops, and those taken back are
 * read through (`standing`), never cleared, so a Redo brings the result back.
 */

import type { RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { CoreRollResult } from 'salvageunion-reference/rules'
import type { PlayAction } from '../../lib/rules/actionList'
import { loggedAs, onMade, onStoodBack, onUnmade, tookOthersIn } from '../../replica/madeHere'
import { onRefusedEdits, refusedEdits } from '../../replica/outbox'
import { SHEET_REDO_SOURCE, SHEET_UNDO_SOURCE } from '../../replica/provenance'
import { MERGED } from '../sheet/changeStory.model'
import type { RollCost, RollPicks } from './sheetRoll.model'

/** `from` is the step Back returns to, and Done where it is a result with rolls left. */
export type RollStep = { from?: RollStep | null } & (
  | { at: 'pick'; only?: readonly PlayAction[] }
  | { at: 'tables' }
  | { at: 'check'; action: PlayAction; picks: RollPicks }
  /** A Heat Check as it fell; `table` is what an overload rolls on, null where the reactor held. */
  | { at: 'heat'; roll: number; heat: number; table: string | null }
  | {
      at: 'result'
      action: PlayAction | null
      table: string
      /** Null where the action is paid and has nothing to roll. */
      roll: CoreRollResult | null
      spent: RollCost | null
      /** The ops of its payment. */
      paid: Written
      /** What the player chose for its X; null where nothing was asked. */
      picks: RollPicks | null
      /** The rolls its payment still has: one a target, where each is rolled for. */
      more: number
      /** What its Push's Heat Check came to, its ops, and the roll it was made on. */
      push: { text: string; wrote: Written; before: Result } | null
      /** The reactor melts down, and the ops that marked the Mech Destroyed for it. */
      meltdown: boolean
      marked: Written | null
    }
)

export type Result = Extract<RollStep, { at: 'result' }>

/** What a roll wrote on this sheet; `alone` where Undo's one step takes back all of it. */
export type Written = { ops: readonly string[]; alone: boolean }

export const NOTHING_WRITTEN: Written = { ops: [], alone: false }

/** Whether a result is on show, or kept for Back. */
export function holdsRoll(step: RollStep | null, was: Result): boolean {
  if (!step) return false
  return (step.at === 'result' && step.roll === was.roll) || holdsRoll(step.from ?? null, was)
}

/** The steps with one result changed, wherever it is kept, also as it was before a Push since undone. */
export function changed(step: RollStep | null, was: Result, now: Partial<Result>): RollStep | null {
  if (!step) return null
  if (step.at === 'result') {
    if (step.roll === was.roll) return { ...step, ...now }
    const before = step.push?.before
    if (before?.roll === was.roll) return { ...before, from: step.from ?? null, ...now }
  }
  return step.from ? { ...step, from: changed(step.from, was, now) } : step
}

/** This tab's changes to the sheet, oldest first, and those that do not stand: taken back, or refused. */
type SheetOps = { made: readonly string[]; back: ReadonlySet<string> }

const NO_OPS: SheetOps = { made: [], back: new Set() }

const gone = ({ ops }: Written, back: SheetOps['back']) => ops.some(op => back.has(loggedAs(op)))

/** The step that is on show, as kept: past a result whose payment was taken back. */
export function onShow(step: RollStep | null, { back }: SheetOps): RollStep | null {
  if (step?.at !== 'result' || !gone(step.paid, back)) return step
  return onShow(step.from ?? null, { made: [], back })
}

/** The first result among these steps with rolls paid for and left, one that a Redo would bring back too. */
export function withRollsLeft(step: RollStep | null): RollStep | null {
  if (!step || (step.at === 'result' && step.more > 0)) return step
  return withRollsLeft(step.from ?? null)
}

/**
 * The steps as the sheet stands: a payment taken back leaves with its result
 * and the rolls it had left, a Push goes back to the roll it was made on, and a
 * Mech no longer marked Destroyed has its meltdown to answer again.
 */
export function standing(step: RollStep | null, { back }: SheetOps): RollStep | null {
  if (!step) return null
  const from = standing(step.from ?? null, { made: [], back })
  if (step.at !== 'result') return { ...step, from }
  if (gone(step.paid, back)) return from
  if (step.push && gone(step.push.wrote, back)) return { ...step.push.before, from }
  return step.marked && gone(step.marked, back)
    ? { ...step, from, meltdown: true, marked: null }
    : { ...step, from }
}

/** Whether the sheet's last change is this result's own, for Undo to take back. */
export function isLast({ paid, push }: Result, { made, back }: SheetOps): boolean {
  const { ops, alone } = push?.wrote ?? paid
  const last = made.findLast(op => !back.has(loggedAs(op)))
  return alone && last !== undefined && ops.at(-1) === last && !tookOthersIn(last)
}

/** The write a roll is making: its Change Log source, and its ops as they are built. */
type Making = { source: string; ops: string[] }

/**
 * This tab's changes to a sheet since it opened. `making` holds the write a
 * roll is making, to learn its ops.
 */
export function useSheetOps(id: string): {
  sheetOps: SheetOps
  making: RefObject<Making | null>
} {
  const [sheetOps, setSheetOps] = useState(NO_OPS)
  const making = useRef<Making | null>(null)
  useEffect(() => {
    setSheetOps(NO_OPS)
    // Each Undo and Redo made, by its own op: the changes it moves, and which way.
    const moves = new Map<string, { ops: string[]; isBack: boolean }>()
    let known = new Set(refusedEdits().map(({ op }) => op.id))
    const stoodBack = (ops: readonly string[], isBack: boolean) =>
      setSheetOps(({ made, back }) => {
        const next = new Set(back)
        const mark = (op: string, off: boolean) => (off ? next.add(op) : next.delete(op))
        for (const op of ops) mark(op, isBack)
        // An Undo or a Redo that is one of them, or went up in one, goes the same way.
        const named = new Set(ops.map(loggedAs))
        for (const [op, moved] of moves) {
          if (!named.has(loggedAs(op))) continue
          for (const each of moved.ops) mark(each, isBack ? !moved.isBack : moved.isBack)
        }
        return { made, back: next }
      })
    const stops = [
      onMade(({ id: op, unitId, source }) => {
        if (unitId !== id) return
        // An Undo or a Redo moves a change made before, and says so once it lands.
        const [from, moved] = source.split(':')
        if (moved !== undefined && (from === SHEET_UNDO_SOURCE || from === SHEET_REDO_SOURCE)) {
          moves.set(op, { ops: moved.split(MERGED), isBack: from === SHEET_UNDO_SOURCE })
          return
        }
        if (making.current?.source === source) making.current.ops.push(op)
        setSheetOps(({ made, back }) => ({ made: [...made, op], back }))
      }),
      onStoodBack(stoodBack),
      onUnmade(gone =>
        setSheetOps(({ made, back }) => ({ made: made.filter(op => op !== gone), back }))
      ),
      // One that waited for the connection and that the room then refused.
      onRefusedEdits(() => {
        const refused = refusedEdits().flatMap(({ op }) => (op.unitId === id ? [op.id] : []))
        const fresh = refused.filter(op => !known.has(op))
        known = new Set(refused)
        stoodBack(fresh, true)
      })
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [id])
  return { sheetOps, making }
}
