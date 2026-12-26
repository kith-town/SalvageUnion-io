/**
 * The shortcuts into a sheet's Roll: "Attack" on a weapon and "Use" on
 * anything else that rolls open the steps with the first one answered. The
 * host is `SheetRoll`; where there is none (a sheet only read, Play, the
 * reference) there are no shortcuts, and a table keeps its own Roll.
 */

import type { ReactNode } from 'react'
import { createContext, createElement, useContext } from 'react'
import type { PlayAction } from '../../lib/rules/actionList'
import { buildRollCopy } from '../../messages/build-roll'
import { RollAct } from './RollAct'
import { attacks } from './sheetRoll.model'

export type SheetRollHost = {
  /** Every action the sheet rolls. */
  actions: readonly PlayAction[]
  /** How many Uses an action has left; null for one with none to count. */
  usesLeft: (action: PlayAction) => number | null
  /** Open the steps for these: the one, or a choice between them. */
  start: (actions: readonly PlayAction[]) => void
  /** Roll a table that costs nothing (a bay's). */
  startTable: (table: string) => void
  /** The table the unit rolls on at 0 HP or SP. */
  atZero: string
  /** Roll a Mech's Heat Check; null on any other unit. */
  startHeatCheck: (() => void) | null
  /** The tables its steps get to. */
  tables: ReadonlySet<string>
}

export const SheetRollContext = createContext<SheetRollHost | null>(null)

/**
 * Whether a table is rolled in this sheet's Roll, so its own place on the
 * sheet only reads. One the steps do not get to (a Passive's) keeps its Roll.
 */
export function useRollsInOnePlace(): (table: string | undefined) => boolean {
  const host = useContext(SheetRollContext)
  return table => table !== undefined && (host?.tables.has(table) ?? false)
}

/** An item as its row knows it: by its slug. */
type RolledItem = {
  slug: string
  /** Which copy of it, where the unit has two (`game-domain/itemCopies`). */
  itemKey?: string
  /** One action of the item, by its name; else every one it rolls. */
  action?: string
  /** The actions its rules give a button each (`otherActionNames`), left to those. */
  except?: readonly string[]
}

export type RollShortcut = (item: RolledItem) => ReactNode | undefined

/**
 * The shortcut for a row, by its item: the button, or undefined where the
 * item rolls nothing (or is not Intact), so a row with none keeps its shape.
 */
export function useRollShortcut(): RollShortcut {
  const host = useContext(SheetRollContext)
  return ({ slug, itemKey, action: named, except = [] }) => {
    const actions = (host?.actions ?? []).filter(
      action =>
        action.companion === undefined &&
        (named === undefined || action.name === named) &&
        !except.includes(action.name) &&
        action.slug === slug &&
        (itemKey === undefined || action.itemKey === itemKey)
    )
    const [first] = actions
    if (!host || !first) return undefined
    return createElement(RollAct, {
      name: named ?? first.ownerName,
      attack: actions.some(attacks),
      onRoll: () => host.start(actions)
    })
  }
}

/** A roll that is due, as a vital's row offers it: its words and its press. */
export type DueRoll = { label: string; onPress: () => void }

/** The rolls a unit's vitals call for at their ends; none on a sheet that rolls nothing. */
export function useDueRolls(): { atZero?: DueRoll; atFullHeat?: DueRoll } {
  const host = useContext(SheetRollContext)
  if (!host) return {}
  const { atZero, startTable, startHeatCheck } = host
  return {
    atZero: {
      label: buildRollCopy('rollOnHit', { table: atZero }),
      onPress: () => startTable(atZero)
    },
    ...(startHeatCheck
      ? {
          atFullHeat: {
            label: buildRollCopy('rollOnHit', { table: buildRollCopy('heatCheck') }),
            onPress: startHeatCheck
          }
        }
      : {})
  }
}

/** A bay's "Use": its table, rolled in the sheet's Roll. Nothing where there is none. */
export function useTableShortcut(): (name: string, table: string | undefined) => ReactNode {
  const host = useContext(SheetRollContext)
  return (name, table) =>
    host && table !== undefined
      ? createElement(RollAct, { name, onRoll: () => host.startTable(table) })
      : null
}
