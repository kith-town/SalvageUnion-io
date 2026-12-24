/**
 * PartTabs — an app page's tabs whose parts are its own (the Training Bay's
 * Pilots, Mechs, Crawlers; the Campaigns' list and the Mediator's Kit), in a
 * `SplitPage`'s header. Each is a link to its part's address on the page
 * (`#shelf-mechs`), so Back walks them; the page shows the one its address
 * names (`useHashPart`) and stays where it is scrolled. They wear a
 * Campaign's tabs (`su-game-tabs`).
 *
 * `Part` is one part: every part is drawn, the others hidden, so what was
 * typed in one (a find) is there on the way back.
 */

import type { ComponentProps, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { Button } from '../atoms/Button'
import { AppLink } from '../shared/AppLink'

/** A tab opens a part of the page it stands on. */
function PartLink(props: ComponentProps<typeof AppLink>) {
  return <AppLink {...props} resetScroll={false} />
}

type PartTab<T extends string> = {
  /** The part's id, its address on the page. */
  part: T
  label: string
  /** How many it holds. */
  count?: number | undefined
}

export function PartTabs<T extends string>({
  label,
  page,
  open,
  tabs
}: {
  label: string
  /** The page's own route in the app (`/`, `/campaigns/`). */
  page: string
  open: T
  tabs: readonly PartTab<T>[]
}) {
  // On a phone the row scrolls: the open tab is brought into it, and the page stays put.
  const row = useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: run again as another tab opens
  useEffect(() => {
    const tab = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (!row.current || !tab) return
    const at = tab.getBoundingClientRect()
    const within = row.current.getBoundingClientRect()
    if (at.left < within.left) row.current.scrollLeft -= within.left - at.left
    else if (at.right > within.right) row.current.scrollLeft += at.right - within.right
  }, [open])
  return (
    <nav ref={row} aria-label={label} className="su-game-tabs su-part-tabs">
      {tabs.map(tab => (
        <Button
          key={tab.part}
          href={`${page}#${tab.part}`}
          linkAs={PartLink}
          size="compact"
          className="su-game-tab"
          aria-current={tab.part === open ? 'page' : undefined}
        >
          {tab.label}
          {tab.count !== undefined && <span className="su-page-tab__count"> {tab.count}</span>}
        </Button>
      ))}
    </nav>
  )
}

/** One of the page's parts; hidden while another is open. */
export function Part({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className="su-part" hidden={!open}>
      {children}
    </div>
  )
}
