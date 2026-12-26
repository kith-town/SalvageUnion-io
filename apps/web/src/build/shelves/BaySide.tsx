/**
 * The Builder's side half, the same on every tab and under the page on a
 * phone: the ways to make something new, and Backups.
 */

import type { ReactNode } from 'react'
import { Button, capsLabel } from '../../components/index'
import { cn } from '../../lib/cn'
import { buildShelvesCopy } from '../../messages/build-shelves'

const TITLE_CAPS = capsLabel({ tracking: 'snug' })

export function BaySide({
  newMech,
  off,
  backups,
  status
}: {
  newMech: ReactNode
  /** Nothing can be saved now: what makes something new stays, switched off. */
  off: boolean
  backups: ReactNode
  /** What the last import said. */
  status: string | null
}) {
  return (
    <div className="su-side-boxes">
      <section className="su-side-box" aria-labelledby="bay-make">
        <h2 id="bay-make" className={cn('su-side-box__title', TITLE_CAPS)}>
          {buildShelvesCopy('makeSomethingNew')}
        </h2>
        <div className="su-side-box__acts">
          <MakeButton href="/pilots/new" off={off}>
            {buildShelvesCopy('newPilot')}
          </MakeButton>
          {newMech}
          <MakeButton href="/crawlers/new" off={off}>
            {buildShelvesCopy('newCrawler')}
          </MakeButton>
          <MakeButton href="/starter" off={off}>
            {buildShelvesCopy('useTheStarterKit')}
          </MakeButton>
        </div>
      </section>
      <div className="su-side-boxes__quiet">{backups}</div>
      <p role="status" aria-live="polite" className="su-shelves-band__status">
        {status}
      </p>
    </div>
  )
}

/** A way to make something: a link, or a button switched off where it stands while nothing can be saved. */
export function MakeButton({
  href,
  off,
  variant = 'default',
  size = 'full',
  children
}: {
  href: string
  off: boolean
  variant?: 'default' | 'primary'
  size?: 'full' | 'compact'
  children: ReactNode
}) {
  return off ? (
    <Button variant={variant} size={size} disabled>
      {children}
    </Button>
  ) : (
    <Button href={href} variant={variant} size={size}>
      {children}
    </Button>
  )
}
