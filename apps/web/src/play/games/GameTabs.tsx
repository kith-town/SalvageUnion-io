/**
 * GameTabs — a Game page's tab row, in the header over the page it switches
 * (Jrvs, Dec 23), so it stands in one place whatever the Game's name or the
 * viewer's role. The tabs every campaign page in the
 * Kith.town family shares (`gameTabs.model.ts`), as folder tabs: the open one
 * joined to the sections under it, marked `aria-current="page"`. Each is a
 * link to its own address, so Back walks them and a tab can be shared; the
 * page stays where it is scrolled.
 *
 * What a role may do changes inside the tabs, never which tabs there are, but
 * for two: Prep is the Mediator's alone, and Kith.town's, hidden by the
 * Mediator, is no player's (`without`). Kith.town's wears a dot while the next
 * session still wants the reader's answer.
 */

import type { ComponentProps } from 'react'
import { useEffect, useRef } from 'react'
import { Button } from '../../components/index'
import { AppLink } from '../../components/shared/AppLink'
import { playGamesCopy } from '../../messages/play-games'
import { playKithCopy } from '../../messages/play-kith'
import type { GameTab } from './gameTabs.model'
import { GAME_TABS, gameTabPath, tabLabel } from './gameTabs.model'
import type { KithSide } from './useKithSide'

/** A tab changes the sections under it, so the page stays where it is scrolled. */
function TabLink(props: ComponentProps<typeof AppLink>) {
  return <AppLink {...props} resetScroll={false} />
}

export function GameTabs({
  gameId,
  tab,
  kith,
  without = [],
  held = false
}: {
  gameId: string
  tab: GameTab
  /** The Game's Kith.town side; undefined until read, null when it could not be. */
  kith: KithSide | null | undefined
  /** The tabs this reader has none of. */
  without?: readonly GameTab[]
  /** Not known yet which tabs there are: the row keeps its place, unseen. */
  held?: boolean
}) {
  const next = kith?.table?.next
  const wanted = next?.canAnswer === true && next.myIntent === null
  // On a narrow phone the row scrolls: the open tab is brought into it, and the page stays put.
  const row = useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: run again as another tab opens
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (!row.current || !open) return
    const at = open.getBoundingClientRect()
    const within = row.current.getBoundingClientRect()
    if (at.left < within.left) row.current.scrollLeft -= within.left - at.left
    else if (at.right > within.right) row.current.scrollLeft += at.right - within.right
  }, [tab])
  return (
    <nav
      ref={row}
      aria-label={playGamesCopy('gameTabs')}
      className="su-game-tabs"
      data-unread={held || undefined}
    >
      {GAME_TABS.filter(name => !without.includes(name)).map(name => (
        <Button
          key={name}
          href={gameTabPath(gameId, name)}
          linkAs={TabLink}
          size="compact"
          className="su-game-tab"
          aria-current={name === tab ? 'page' : undefined}
        >
          {tabLabel(name)}
          {name === 'kith' && wanted && (
            <span className="su-game-tab__dot">
              <span className="su-sr-only">{playKithCopy('answerWanted')}</span>
            </span>
          )}
        </Button>
      ))}
    </nav>
  )
}
