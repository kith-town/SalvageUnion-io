/**
 * GameWiki — a Game's Wiki tab, for its Mediator and its crew alike: the kit's
 * `<st-wiki>`, the same on every Kith.town site. Kith.town keeps the pages and
 * says who may change them (docs/architecture/kith.md §14); what is open is in the address.
 */

import { useRouter } from '@tanstack/react-router'
import { gamePath } from 'game-domain/entityKinds'
import type { WikiView } from 'kithtown/kith/core'
import type { WikiGo } from 'kithtown/kith/ui/react/wiki'
import { Wiki } from 'kithtown/kith/ui/react/wiki'
import { wikiDoor } from 'kithtown/kith/ui/wiki'
import { useCallback, useMemo } from 'react'
import { appPath } from '../../lib/appBase'
import { playGamesCopy } from '../../messages/play-games'
import { playSafetyCopy } from '../../messages/play-safety'
import { gameWikiPath } from '../../rooms/routes'
import { wikiDraftsOf, wikiPath, wikiSearch } from './gameWiki.model'

export function GameWiki({ gameId, view }: { gameId: string; view?: WikiView | undefined }) {
  // Probed: a component test may have no router, and the element then keeps its own place.
  const router = useRouter({ warn: false })
  // The same door while the Game is the same: a new one reads again.
  const door = useMemo(() => wikiDoor(gameWikiPath(gameId)), [gameId])
  const to = useCallback((at: WikiView) => appPath(wikiPath(gameId, at)), [gameId])
  const go = ({ detail }: CustomEvent<WikiGo>) => {
    void router?.navigate({
      to: gamePath(gameId),
      search: wikiSearch(detail.view),
      replace: detail.replace,
      // The wiki brings what it opens into view itself.
      resetScroll: false
    } as never)
  }
  return (
    <section aria-label={playGamesCopy('tabWiki')}>
      <Wiki
        door={door}
        view={view}
        to={to}
        runner={playSafetyCopy('runner')}
        drafts={wikiDraftsOf(gameId)}
        onStWikiGo={go}
      />
    </section>
  )
}
