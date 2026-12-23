import { Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RefObjectTable } from 'salvageunion-reference'
import { NO_EFFECT, rollOnTable } from 'salvageunion-reference'
import { CopiedIcon, CopiedStatus, useCopied } from '../components/app'
import type { RollTableType } from '../components/index'
import {
  Button,
  digestColumnsTable,
  digestRollTable,
  RollTableInstrument,
  TraitProse,
  toast,
  tokens
} from '../components/index'
import { dieForTable } from '../lib/dice'
import { useStanding } from '../lib/useStanding'
import { playCopy } from '../messages/play'
import { useFoldRolledTables, usePrivateRolls } from './privateRolls.model'

/** Where a roll landed, and the words it reads as (the log, Copy). */
type Landed =
  | { kind: 'bands'; key: string; roll: number; text: string }
  | { kind: 'columns'; column: string; entry: string; text: string }
  | { kind: 'none'; roll: number; text: string }

/**
 * Play's roll table (the Tables column): the shared
 * `RollTableInstrument` (hard rule R8), as every card and SRD page draws it, banded
 * in the surface's `tone`. This file is only the host: the dice, the Game log hand-off
 * and the Copy of the last result.
 *
 * - The instrument's Roll the Die button is the one roll control; pressing it
 *   again rolls again, and the mark moves.
 * - A named table rolls through @randsum/games/salvageunion (`dieForTable`), any
 *   other on a plain d20; `rollOnTable` reads the row by the same total, or
 *   for a COLUMNS table (Callsign) two d20s: the column, then the entry.
 * - Every roll is handed to `onRollResult`, which Play records on its roll
 *   log (ruleset §1.3), a roll on no row as `NO_EFFECT`. No toast repeats
 *   it: the marked row is the result, shown once (r6 A4).
 */
export function PlayRollTable({
  table,
  name,
  size = 'full',
  tone,
  onRollResult,
  rollNow = false
}: {
  table: RollTableType
  /** Roll once as it opens: a press made elsewhere for it (the zero toast's, r5 A1). */
  rollNow?: boolean
  /** The table's name: the bar's title and its die. */
  name: string
  /** `full` reads a table on its own; `mini` is the Tables column's. */
  size?: 'full' | 'mini'
  /** The surface's tone (a CSS colour), whose band paints every other row. */
  tone?: string
  /**
   * Called with the outcome's text, its roll key and the dice (one d20, or the
   * column's and the entry's for a COLUMNS table) on every roll.
   */
  onRollResult?: (text: string, key: string, dice: number[]) => void
}) {
  const [landed, setLanded] = useState<Landed | null>(null)
  const privately = usePrivateRolls()
  // The Mediator's: rolled, the table folds to the row it landed on (r6 B6).
  const fold = useFoldRolledTables()
  const [whole, setWhole] = useState(false)
  const isColumns = table.type === 'columns'
  const rows = isColumns ? [] : digestRollTable(table)

  const standing = useStanding({ onRollResult })

  /**
   * One roll on the table (`rollOnTable` owns the flat-vs-columns branch, as
   * the Training Bay and the bot read it): a banded row, a column's entry, or
   * a roll that lands on no row (`NO_EFFECT`), which is still a roll.
   */
  const inTheAir = useRef(false)
  const roll = () => {
    // One throw at a time, whichever control pressed it.
    if (inTheAir.current) return
    inTheAir.current = true
    setWhole(false)
    dieForTable(name)
      .then(d20 => {
        // Another table is open by now: this one's dice were never thrown.
        const here = standing.current
        if (here === null) return
        const outcome = rollOnTable(table as RefObjectTable, d20)
        if (!outcome.success) return
        if (outcome.kind === 'columns') {
          const { columnKey, columnRoll, entryRoll, value } = outcome
          const entryKey = String(outcome.entryKey)
          setLanded({ kind: 'columns', column: columnKey, entry: entryKey, text: value })
          here.onRollResult?.(value, entryKey, [columnRoll, entryRoll])
          return
        }
        if (outcome.kind === 'no-effect') {
          setLanded({ kind: 'none', roll: outcome.roll, text: NO_EFFECT })
          here.onRollResult?.(NO_EFFECT, '', [outcome.roll])
          return
        }
        const { key, roll: die } = outcome
        // The row as this table draws it, by the same key.
        const entry = rows.find(row => row.key === key) ?? {
          label: outcome.label,
          value: outcome.value
        }
        const text = entry.label ? `${entry.label}: ${entry.value}` : entry.value
        setLanded({ kind: 'bands', key, roll: die, text })
        here.onRollResult?.(text, key, [die])
      })
      .catch(() => toast(playCopy('rollFailed')))
      .finally(() => {
        inTheAir.current = false
      })
  }

  // A press made elsewhere for this table rolls it once, as it opens.
  const rolled = useRef(false)
  useEffect(() => {
    if (!rollNow || rolled.current) return
    rolled.current = true
    roll()
  })

  // Copied is the control's own Check swap and a polite status, never a toast
  // (chrome K5); a refused clipboard (an insecure page, an iframe) says so.
  const { copied, flash } = useCopied()
  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(flash, () => toast(playCopy('copyFailed')))
  }

  const landedKey = landed?.kind === 'bands' ? landed.key : null
  const folded = fold && !whole && landedKey !== null
  const bands = folded ? rows.filter(row => row.key === landedKey) : rows

  return (
    <RollTableInstrument
      name={name}
      title={name}
      size={size}
      tone={tone}
      stamp={
        privately
          ? playCopy('rollPrivatelyStamp')
          : isColumns
            ? playCopy('rollTheDiceStamp')
            : undefined
      }
      onRoll={roll}
      actions={
        landed ? (
          <>
            {fold && landed.kind === 'bands' && (
              <Button
                size="compact"
                className="su-roll__control"
                aria-expanded={!folded}
                onClick={() => setWhole(folded)}
              >
                {folded ? playCopy('wholeTable') : playCopy('foldTable')}
              </Button>
            )}
            <Button
              size="compact"
              className="su-roll__control"
              onClick={() => copy(landed.text)}
              aria-label={playCopy('copyResultToClipboard')}
            >
              {playCopy('copy')}
              <CopiedIcon
                copied={copied}
                size="compact"
                icon={<Copy aria-hidden="true" size={tokens.iconSize.compact} />}
              />
            </Button>
            <CopiedStatus copied={copied} />
          </>
        ) : undefined
      }
      table={
        table.type === 'columns'
          ? {
              kind: 'columns',
              columns: digestColumnsTable(table as RefObjectTable),
              mark:
                landed?.kind === 'columns'
                  ? { column: landed.column, entry: landed.entry }
                  : undefined
            }
          : {
              kind: 'bands',
              rows: bands.map(row => ({ ...row, value: <TraitProse text={row.value} /> })),
              mark: landed?.kind === 'bands' ? { key: landed.key, roll: landed.roll } : undefined
            }
      }
    />
  )
}
