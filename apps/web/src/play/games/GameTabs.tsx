/**
 * GameTabs — a Game page's tab row, on a line of its own under the band, on
 * the sections it switches (Jrvs, Dec 22), so it stands in one place whatever
 * the Game's name or the viewer's role. The tabs every campaign page in the
 * Kith.town family shares (`gameTabs.model.ts`), as folder tabs: the open one
 * joined to the sections under it, marked `aria-current="page"`. Each is a
 * link to its own address, so Back walks them and a tab can be shared; the
 * page stays where it is scrolled.
 *
 * What a role may do changes inside the tabs, never which tabs there are.
 */

import type { ComponentProps } from 'react'
import { Button } from '../../components/index'
import { AppLink } from '../../components/shared/AppLink'
import { playGamesCopy } from '../../messages/play-games'
import type { GameTab } from './gameTabs.model'
import { GAME_TABS, gameTabPath } from './gameTabs.model'

/** A tab's words, each key said whole so the copy catalogue sees it. */
function tabLabel(tab: GameTab): string {
  if (tab === 'crew') return playGamesCopy('tabCrew')
  if (tab === 'table') return playGamesCopy('tabTable')
  if (tab === 'safety') return playGamesCopy('tabSafety')
  return playGamesCopy('tabOverview')
}

/** A tab changes the sections under it, so the page stays where it is scrolled. */
function TabLink(props: ComponentProps<typeof AppLink>) {
  return <AppLink {...props} resetScroll={false} />
}

export function GameTabs({ gameId, tab }: { gameId: string; tab: GameTab }) {
  return (
    <nav aria-label={playGamesCopy('gameTabs')} className="su-game-tabs">
      {GAME_TABS.map(name => (
        <Button
          key={name}
          href={gameTabPath(gameId, name)}
          linkAs={TabLink}
          size="compact"
          className="su-game-tab"
          aria-current={name === tab ? 'page' : undefined}
        >
          {tabLabel(name)}
        </Button>
      ))}
    </nav>
  )
}
