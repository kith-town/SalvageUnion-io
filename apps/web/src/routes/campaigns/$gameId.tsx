/**
 * A Game's page — /campaigns/:gameId (ADR-052 §5)
 *
 * The Game's page: its party, proposals,
 * the invite, the Mediator, their Prep and the Game's settings (`GamePage`). Who may see it is `games.get`'s question, asked live in
 * the component: a Game you are not in reads as an explanation.
 */

import { createFileRoute } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import type { WikiView } from 'kithtown/kith/core'
import { wikiViewOf } from 'kithtown/kith/core'
import { areaTitle } from '../../lib/pageTitle'
import { routesCopy } from '../../messages/routes'
import { GamePage } from '../../play/games/GamePage'
import type { GameTab } from '../../play/games/gameTabs.model'
import { parseGameTab } from '../../play/games/gameTabs.model'

export const Route = createFileRoute('/campaigns/$gameId')({
  head: () => ({ meta: [{ title: areaTitle(PRODUCT.play, routesCopy('game')) }] }),
  // The page's tab (`?tab=party`); Overview is the page with none.
  validateSearch: (search: Record<string, unknown>): { tab?: GameTab } & WikiView => {
    const tab = parseGameTab(search.tab)
    // The Wiki tab's own page, search and filters go with it.
    if (tab === 'wiki') return { tab, ...wikiViewOf(search) }
    return tab === 'overview' ? {} : { tab }
  },
  component: GamePageRoute
})

function GamePageRoute() {
  const { gameId } = Route.useParams()
  const { tab, ...rest } = Route.useSearch()
  // Parsed again here: the router keeps a raw value that `validateSearch` dropped.
  return <GamePage gameId={gameId} tab={parseGameTab(tab)} wiki={wikiViewOf(rest)} />
}
