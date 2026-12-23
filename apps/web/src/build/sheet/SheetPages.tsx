import type { ComponentProps } from 'react'
import { Button, cn } from '../../components/index'
import { AppLink } from '../../components/shared/AppLink'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { SheetTab } from './sheetTab.model'
import { sheetTabHref } from './sheetTab.model'

const TAB_LABEL: Record<SheetTab, string> = {
  sheet: buildSheetCopy('sheetTab'),
  cargo: buildSheetCopy('cargo'),
  related: buildSheetCopy('relatedUnits'),
  story: buildSheetCopy('storyTab'),
  log: buildSheetCopy('logTab'),
  party: buildSheetCopy('party')
}

/** A tab changes the section under it, so the page stays where it is scrolled. */
function TabLink(props: ComponentProps<typeof AppLink>) {
  return <AppLink {...props} resetScroll={false} />
}

/**
 * The sheet's tabs, in its header over the page they switch (the shared sheet
 * layout's split view; under the strip on a phone), the open one joined to the
 * page below it. Each is a link that names its tab. The condensed bar draws
 * them again (`inBar`), where `onPick` brings the section's start into view.
 * Inside another page (Play's crewmate sheet and sheet pane) the host owns the
 * address, so `pick` swaps the page in place: buttons, the shown one pressed.
 */
export function SheetPages({
  tabs,
  here,
  path,
  pick,
  inBar = false,
  onPick
}: {
  tabs: readonly SheetTab[]
  here: SheetTab
  path: string
  pick?: ((tab: SheetTab) => void) | undefined
  inBar?: boolean
  onPick?: () => void
}) {
  return (
    <nav
      aria-label={buildSheetCopy(inBar ? 'sheetPagesInBar' : 'sheetPages')}
      className={cn(inBar ? 'su-sheet-bar__tabs' : 'su-sheet-tabs')}
      data-print="hide"
    >
      {tabs.map(tab => (
        <Button
          key={tab}
          {...(pick
            ? {
                type: 'button',
                onClick: () => {
                  pick(tab)
                  onPick?.()
                }
              }
            : { href: sheetTabHref(path, tab), linkAs: TabLink, onClick: onPick })}
          // A link's here-state is its page; a button's, the shown one of the set.
          aria-current={tab === here ? (pick ? true : 'page') : undefined}
          variant={inBar && tab === here ? 'ink' : undefined}
          size="compact"
          className={inBar ? 'su-page-action' : 'su-sheet-tab'}
        >
          {TAB_LABEL[tab]}
        </Button>
      ))}
    </nav>
  )
}
