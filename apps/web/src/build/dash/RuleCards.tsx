/**
 * RuleCards — a section of what a unit has, each thing a card with its rules
 * printed: a mech's Systems and Modules, a crawler's bays, a pilot's
 * gear. It takes the open Ledger's props, so a section words its rows once: the
 * card's head is a band in the unit's colour with the name cut out of it (R45),
 * a crew lead's HP and the cost big on the band beside its way
 * into the Roll, the rules under them, and the other figures, its
 * condition and Edit's controls close it. Damage, Range and the kind of action are
 * the rules' own line (`RowRules`), so a card with rules leaves their columns out.
 * Paper prints the Ledger itself, its rules open where the section says `whole`:
 * a mech's and a crawler's do, a pilot's keeps to its two pages (r8 F2).
 */

import type { ReactNode } from 'react'
import { useId } from 'react'
import type { LedgerColumn, LedgerOpenProps, LedgerRow } from '../../components/index'
import { capsLabel, InlineRef, Ledger, Mention, SlabSection } from '../../components/index'
import { cn } from '../../lib/cn'
import { usePrinting } from '../sheet/printing.model'

/** What a card's head sets big, on the right. */
const HEAD = new Set(['damage', 'hp', 'cost'])
/** What a card's own rules already say. */
const SAID = new Set(['action', 'range', 'damage'])

/** The name on its cut-out, in the caps every cut-out wears. */
const NAME = cn('su-rule-card__name', capsLabel({ weight: 'inherit' }))

const isBlank = (cell: ReactNode): boolean => cell === undefined || cell === null || cell === ''

function RuleCard({
  row,
  columns,
  edit
}: {
  row: LedgerRow
  columns: readonly LedgerColumn[]
  edit: boolean
}) {
  const id = useId()
  const cells = columns
    .map((column, at) => ({ column, cell: row.cells[at] }))
    .filter(({ cell }) => !isBlank(cell))
  const said = (key: string) => row.detail !== undefined && SAID.has(key)
  const head = cells.filter(({ column }) => HEAD.has(column.key) && !said(column.key))
  // Uses first: it is the one figure of these that play changes.
  const foot = cells
    .filter(({ column }) => !HEAD.has(column.key) && !said(column.key))
    .sort((a, b) => Number(b.column.key === 'uses') - Number(a.column.key === 'uses'))
  // Edit's controls are many and close the card; Read's one is its way into the Roll.
  const act = edit ? undefined : row.controls
  return (
    <li>
      <article className="su-rule-card" aria-labelledby={id} data-dim={row.dim ? '' : undefined}>
        <header className="su-rule-card__head">
          <h3 id={id} className={NAME}>
            {row.entityRef ? (
              <Mention entityRef={row.entityRef} goes>
                {row.name}
              </Mention>
            ) : row.href ? (
              <InlineRef href={row.href}>{row.name}</InlineRef>
            ) : (
              row.name
            )}
          </h3>
          {row.meta && <span className="su-rule-card__meta">{row.meta}</span>}
          {row.stamp && <span className="su-rule-card__stamp">{row.stamp}</span>}
          {(head.length > 0 || act) && (
            <span className="su-rule-card__end">
              {head.map(({ column, cell }) => (
                <span key={column.key} className="su-rule-card__figure" title={column.title}>
                  {column.key === 'hp' && <small>{column.label}</small>}
                  {cell}
                </span>
              ))}
              {act}
            </span>
          )}
        </header>
        {row.under}
        {row.detail}
        {(foot.length > 0 || row.mark || (edit && row.controls)) && (
          <footer className="su-rule-card__foot">
            {row.mark}
            {foot.map(({ column, cell }) => (
              <span key={column.key}>
                {column.label.length > 3 ? column.label : column.title} <b>{cell}</b>
              </span>
            ))}
            {edit && row.controls && <span className="su-rule-card__controls">{row.controls}</span>}
          </footer>
        )}
      </article>
    </li>
  )
}

type RuleCardsProps = LedgerOpenProps & {
  /** Edit: each card's controls close it. */
  edit?: boolean
}

export function RuleCards({ edit = false, ...ledger }: RuleCardsProps) {
  const printing = usePrinting()
  if (printing) return <Ledger {...ledger} />
  const { title, as, tally, note, actions, lead, columns, groups, empty } = ledger
  const rows = groups.flatMap(group => group.rows)
  return (
    <SlabSection
      as={as ?? 'h2'}
      title={title}
      count={note ?? tally}
      actions={actions}
      className="su-rule-cards"
    >
      {lead}
      {rows.length === 0 ? (
        empty && <p className="su-dash-quiet">{empty}</p>
      ) : (
        // `data-form`: a list's form, the same in Read and Edit (R11).
        <ul className="su-rule-cards__list" data-form="cards">
          {rows.map(row => (
            <RuleCard key={row.id} row={row} columns={columns} edit={edit} />
          ))}
        </ul>
      )}
    </SlabSection>
  )
}
