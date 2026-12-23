/**
 * PageTabs — a Reference page's tabs, in a split page's header over its white
 * half (`SplitFrame`'s `tabs`): the pages that stand beside this one, each a
 * link, the open one its paper. No line round them, as the page has none. The
 * app's own pages press theirs (`su-sheet-tab`); these are addresses.
 */

import { cn } from '../../lib/cn'
import { capsLabel } from '../atoms/capsLabel'

const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

export type PageTab = {
  label: string
  href: string
  /** How much is there (`Chassis 51`). */
  count?: number | undefined
  /** This page. */
  here?: boolean | undefined
}

export function PageTabs({ label, tabs }: { label: string; tabs: readonly PageTab[] }) {
  return (
    <nav aria-label={label} className="su-page-tabs">
      {tabs.map(({ label: name, href, count, here }) => (
        <a
          key={href}
          href={href}
          aria-current={here ? (href.startsWith('#') ? 'true' : 'page') : undefined}
          className={cn('su-page-tab su-focus-ring', CAPS)}
        >
          {name}
          {count !== undefined && <span className="su-page-tab__count"> {count}</span>}
        </a>
      ))}
    </nav>
  )
}
