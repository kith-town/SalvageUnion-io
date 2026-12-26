// The wizard's picker: the Ledger in select (ledger.md L7), in the wizard's
// band paint, its rows read off the step's own records.
//
// Two picks:
//  - one of the rows (the default): each row is a radio, the picked row inked.
//  - `count`: any number of copies of any rows. The row's radio is then what
//    the detail beside the list shows, and its last cell is the count's own
//    stepper (`Stat` in edit, ruleset §6.2). A row with a copy is inked.
import type { ReactNode } from 'react'
import { Fragment } from 'react'
import type { BookCite } from 'salvageunion-reference'
import { formatCite } from 'salvageunion-reference'
import { CiteLine, Ledger, Stat } from '../../components/index'
import { buildWizardCopy } from '../../messages/build-wizard'
import type { PickColumn } from './pickLedger.model'
import { ledgerColumns, WIZ_PAINT } from './pickLedger.model'

type PickCount<T> = {
  /** The trailing column's stamp (`Qty`). */
  label: string
  value: (row: T) => number
  /** The most copies the row may hold now (its count plus what still fits). */
  max: (row: T) => number
  onChange: (row: T, next: number) => void
}

type PickListProps<T> = {
  /** The picker's title, on the head's cut-out; it names the list too. */
  title: string
  /** The head strip's last mark: what the pick asks (`Choose 1`) or its budget. */
  note?: ReactNode
  rows: readonly T[]
  rowKey: (row: T) => string
  rowName: (row: T) => string
  columns: readonly PickColumn<T>[]
  /** The picked row's key; with `count`, the row the detail shows. */
  selected: string | undefined
  onSelect: (key: string) => void
  /** With it the pick is a count a row. */
  count?: PickCount<T>
  /** One stamp at the name's end (`Suggested`). */
  stamp?: (row: T) => ReactNode
  /** Under a picked row's name: its made choices (`CHOSEN | Energy`, R60). */
  under?: (row: T) => ReactNode
  /** Under a row's name at every width: a few words on what it is. */
  about?: (row: T) => ReactNode
  /** Under every row's name on a phone only: a column the phone drops, said there (r7 F6). */
  phoneUnder?: (row: T) => ReactNode
  /** Why a row cannot be picked now; it dims, and says why on a pointer. */
  disabled?: (row: T) => string | undefined
  /** A dimmed row's reason in a word or two, marked on the row itself, undimmed (r4 E22). */
  why?: (row: T) => string | undefined
  /**
   * The words `why` may come to say as the player picks. The name column is as
   * wide as the widest of them from the start, so a row that stops being
   * pickable moves no column.
   */
  whys?: readonly string[]
  /** The selected row's card, opened under its line where no column stands beside the list. */
  detail?: (row: T) => ReactNode
  /** `always`: the detail opens under its line at every width (a row's own fields). */
  detailAt?: 'narrow' | 'always'
  /** The foot: where the book prints it, on its cut-out, a plain fact left of it (`COSTS | …`). */
  foot?: { cite?: BookCite; meta?: { label: string; value: string } }
}

export function PickList<T>({
  title,
  note,
  rows,
  rowKey,
  rowName,
  columns,
  selected,
  onSelect,
  count,
  stamp,
  under,
  about,
  phoneUnder,
  disabled,
  why,
  whys = [],
  detail,
  detailAt,
  foot
}: PickListProps<T>) {
  const widest = whys.reduce((a, b) => (b.length > a.length ? b : a), '')
  const stampOf = (row: T, mark: string) => (
    <>
      {stamp?.(row)}
      <span className="su-ledger__why">
        <Stat size="mini" label={mark} />
      </span>
    </>
  )
  return (
    <Ledger
      label={title}
      nameLabel={title}
      paint={WIZ_PAINT}
      note={note}
      columns={ledgerColumns(columns)}
      select={{ selected, onSelect, ...(detailAt ? { detailAt } : {}) }}
      {...(count ? { trailingLabel: count.label } : {})}
      rows={rows.map(row => {
        const key = rowKey(row)
        const name = rowName(row)
        const copies = count?.value(row) ?? 0
        const picked = count ? copies > 0 : key === selected
        // A row holding copies is never dimmed: its `+` alone says it is full.
        const blocked = count && copies > 0 ? undefined : disabled?.(row)
        const mark = blocked === undefined ? undefined : why?.(row)
        return {
          id: key,
          name,
          entityRef: undefined,
          stamp: mark === undefined ? stamp?.(row) : stampOf(row, mark),
          cells: columns.map(column => column.value(row)),
          under: underOf(picked ? under?.(row) : undefined, phoneUnder?.(row), about?.(row)),
          ...(count ? { picked } : {}),
          ...(blocked !== undefined ? { blocked } : {}),
          ...(detail && key === selected ? { detail: detail(row) } : {}),
          ...(count
            ? {
                trailing: (
                  <PickStepper
                    name={name}
                    label={count.label}
                    copies={copies}
                    most={count.max(row)}
                    onChange={next => count.onChange(row, next)}
                  />
                )
              }
            : {})
        }
      })}
      {...(widest === ''
        ? {}
        : {
            sizer: rows.map(row => ({
              id: rowKey(row),
              name: rowName(row),
              entityRef: undefined,
              stamp: stampOf(row, widest),
              cells: columns.map(() => '')
            }))
          })}
      {...(foot?.cite ? { foot: <CiteLine text={formatCite(foot.cite)} /> } : {})}
      {...(foot?.meta ? { footMeta: [foot.meta] } : {})}
    />
  )
}

/** What stands under a row's name: what it is, its made choices, then its phone-only line. */
function underOf(made: ReactNode, phone: ReactNode, about: ReactNode): ReactNode {
  const lines = [
    about,
    made,
    phone ? (
      <span key="phone" className="su-wiz-phone-under">
        {phone}
      </span>
    ) : undefined
  ].filter(Boolean)
  return lines.length > 1 ? lines.map((line, i) => <Fragment key={i}>{line}</Fragment>) : lines[0]
}

/**
 * A row's count: the one stepper for a count (`Stat` in edit, ruleset §6.2).
 * On a picked row, an ink ground, the ledger's stylesheet gives it the on-ink plate.
 */
function PickStepper({
  name,
  label,
  copies,
  most,
  onChange
}: {
  name: string
  label: string
  copies: number
  most: number
  onChange: (next: number) => void
}) {
  return (
    <Stat
      label={label}
      value={copies}
      size="mini"
      mode="edit"
      ceiling={most}
      stepperLabel={buildWizardCopy('count', { name })}
      onChange={onChange}
    />
  )
}
