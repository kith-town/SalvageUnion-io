/**
 * PageTabs — a Reference page's tabs, in a split page's header over its white
 * half (`SplitFrame`'s `tabs`): the pages that stand beside this one, each a
 * link, the open one its paper. No line round them, as the page has none. The
 * app's own pages press theirs (`su-sheet-tab`); these are addresses.
 */

import type { CSSProperties } from 'react'
import { foregroundOn } from '../../design/contrast'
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
  /** Its colour when it is the open one, where what it opens has its own (the home's). */
  fill?: string | undefined
}

function tabPaint(fill: string): CSSProperties {
  const ink = foregroundOn(fill, 'ink') === 'paper' ? 'var(--color-paper)' : 'var(--color-tone-ink)'
  return { '--su-tab-tone': fill, '--on-su-tab-tone': ink } as CSSProperties
}

export function PageTabs({ label, tabs }: { label: string; tabs: readonly PageTab[] }) {
  return (
    <nav aria-label={label} className="su-page-tabs">
      {tabs.map(({ label: name, href, count, here, fill }) => (
        <a
          key={href}
          href={href}
          aria-current={here ? (href.startsWith('#') ? 'true' : 'page') : undefined}
          className={cn('su-page-tab su-focus-ring', CAPS)}
          style={fill === undefined ? undefined : tabPaint(fill)}
        >
          {name}
          {count !== undefined && <span className="su-page-tab__count"> {count}</span>}
        </a>
      ))}
    </nav>
  )
}
