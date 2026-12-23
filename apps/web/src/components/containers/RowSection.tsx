/**
 * RowSection — a section of a document to read (`/about`): a rule in the
 * page's colour, the section's name under it, and its words beside the name on
 * a wide screen, under it on a narrow one. No panel, no cut-out: the words are
 * on the page itself (`pages-docs.css`).
 */

import type { ReactNode } from 'react'
import { capsLabel } from '../atoms/capsLabel'

const TITLE_CAPS = capsLabel({ tracking: 'snug' })

export function RowSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="su-row-section">
      <h2 className={`su-row-section__title ${TITLE_CAPS}`}>{title}</h2>
      <div className="su-row-section__body">{children}</div>
    </section>
  )
}
