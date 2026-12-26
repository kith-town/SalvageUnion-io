import { Copy } from 'lucide-react'
import { useRef, useState } from 'react'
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

/** Where a roll landed, and the words it reads as (the log, Copy). */
type Landed =
  | { kind: 'bands'; key: string; roll: number; text: string }
  | { kind: 'columns'; column: string; entry: string; text: string }
  | { kind: 'none'; roll: number; text: string }

/**
 * An encounter's pinned roll table (Prep): the shared
 * `RollTableInstrument` (hard rule R8), as every card and SRD page draws it, banded
 * in the surface's `tone`. This file is only the host: the dice
 * and the Copy of the last result.
 *
 * - The instrument's Roll the Die button is the one roll control; pressing it
 *   again rolls again, and the mark moves.
 * - A named table rolls through @randsum/games/salvageunion (`dieForTable`), any
 *   other on a plain d20; `rollOnTable` reads the row by the same total, or
 *   for a COLUMNS table (Callsign) two d20s: the column, then the entry.
 * - No toast repeats the roll: the marked row is the result, shown once (r6 A4).
 */
export function PlayRollTable({
  table,
  name,
  size = 'full',
  tone
}: {
  table: RollTableType
  /** The table's name: the bar's title and its die. */
  name: string
  /** `full` reads a table on its own; `mini` is the Tables column's. */
  size?: 'full' | 'mini'
  /** The surface's tone (a CSS colour), whose band paints every other row. */
  tone?: string
}) {
  const [landed, setLanded] = useState<Landed | null>(null)
  const isColumns = table.type === 'columns'
  const rows = isColumns ? [] : digestRollTable(table)

  const standing = useStanding(true)

  /**
   * One roll on the table (`rollOnTable` owns the flat-vs-columns branch, as
   * the Builder and the bot read it): a banded row, a column's entry, or
   * a roll that lands on no row (`NO_EFFECT`), which is still a roll.
   */
  const inTheAir = useRef(false)
  const roll = () => {
    // One throw at a time, whichever control pressed it.
    if (inTheAir.current) return
    inTheAir.current = true
    dieForTable(name)
      .then(d20 => {
        // Another table is open by now: this one's dice were never thrown.
        if (standing.current === null) return
        const outcome = rollOnTable(table as RefObjectTable, d20)
        if (!outcome.success) return
        if (outcome.kind === 'columns') {
          const { columnKey, value } = outcome
          const entryKey = String(outcome.entryKey)
          setLanded({ kind: 'columns', column: columnKey, entry: entryKey, text: value })
          return
        }
        if (outcome.kind === 'no-effect') {
          setLanded({ kind: 'none', roll: outcome.roll, text: NO_EFFECT })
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
      })
      .catch(() => toast(playCopy('rollFailed')))
      .finally(() => {
        inTheAir.current = false
      })
  }

  // Copied is the control's own Check swap and a polite status, never a toast
  // (chrome K5); a refused clipboard (an insecure page, an iframe) says so.
  const { copied, flash } = useCopied()
  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(flash, () => toast(playCopy('copyFailed')))
  }

  return (
    <RollTableInstrument
      name={name}
      title={name}
      size={size}
      tone={tone}
      stamp={isColumns ? playCopy('rollTheDiceStamp') : undefined}
      onRoll={roll}
      actions={
        landed ? (
          <>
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
              rows: rows.map(row => ({ ...row, value: <TraitProse text={row.value} /> })),
              mark: landed?.kind === 'bands' ? { key: landed.key, roll: landed.roll } : undefined
            }
      }
    />
  )
}
