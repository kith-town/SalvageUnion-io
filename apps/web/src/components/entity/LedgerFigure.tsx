import type { CSSProperties, ReactNode } from 'react'
import { cellBody, isEmpty } from './ledgerCell'

/**
 * What a cell draws: `—` where it is empty, its figure in its column's box
 * (`figureWidths`), so units stand under units, or its words, which read on two
 * lines where the list is told apart by them (`prose`).
 */
export function LedgerFigure({
  cell,
  width,
  prose = false
}: {
  cell: ReactNode
  width: number | undefined
  prose?: boolean
}) {
  if (isEmpty(cell)) return '—'
  if (prose) return <span className="su-ledger__words">{cellBody(cell)}</span>
  if (width === undefined) return cellBody(cell)
  return (
    <span className="su-ledger__figure" style={{ '--su-figure': `${width}ch` } as CSSProperties}>
      {cellBody(cell)}
    </span>
  )
}
