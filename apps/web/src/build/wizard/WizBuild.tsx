/**
 * WizBuild: the unit filling in down a builder's side half, laid out as the top
 * of its sheet is: its line art on the colour, then a cream box a number.
 */

import type { ReactNode } from 'react'
import { isCutoutUrl } from 'salvageunion-reference'
import { assetDerivativeUrl } from 'salvageunion-reference/assetDerivatives'
import { capsLabel } from '../../components/index'
import { cn } from '../../lib/cn'

const CAPS = capsLabel()

/** The numbers, each a `Stat`, three to a line. */
export function WizFigures({ label, children }: { label?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a run of read-outs, not a form's fields
    <div className="su-wiz-figures" {...(label ? { role: 'group', 'aria-label': label } : {})}>
      {children}
    </div>
  )
}

export function WizBuild({
  name,
  art,
  children,
  note
}: {
  /** What it is so far ("Mazona"), once that is picked. */
  name?: string | undefined
  /** Its art's master, in the art bucket: line art, or a cut-out. */
  art?: string | undefined
  /** Its numbers, a `Stat` each. */
  children: ReactNode
  /** One more line in words, on the colour. */
  note?: ReactNode
}) {
  return (
    <div className="su-wiz-build">
      {art && (
        <img
          className="su-wiz-build__art"
          data-cutout={isCutoutUrl(art) ? '' : undefined}
          src={assetDerivativeUrl(art, 440)}
          alt=""
        />
      )}
      {name && <p className={cn('su-wiz-build__name', CAPS)}>{name}</p>}
      <WizFigures>{children}</WizFigures>
      {note && <p className="su-wiz-build__note">{note}</p>}
    </div>
  )
}
