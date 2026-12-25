/**
 * WizChoice: one way to go on, on a page that asks which: its name, a few
 * words where it needs them, then its acts. Ways stand side by side where they fit, a line between.
 */

import type { ReactNode } from 'react'

export function WizChoice({
  title,
  body,
  cite,
  acts,
  children
}: {
  title: string
  body?: ReactNode
  /** Where the book prints it. */
  cite?: string
  acts?: ReactNode
  /** What it is chosen from (a list of patterns), under the words. */
  children?: ReactNode
}) {
  return (
    <section className="su-wiz-choice" aria-label={title}>
      <h2 className="su-wiz-choice__title">{title}</h2>
      {body && <p className="su-wiz-choice__words">{body}</p>}
      {cite && <p className="su-wiz-choice__cite">{cite}</p>}
      {acts && <div className="su-wiz-choice__acts">{acts}</div>}
      {children}
    </section>
  )
}
