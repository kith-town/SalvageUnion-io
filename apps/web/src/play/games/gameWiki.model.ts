/** What a Game's Wiki tab and Prep's "Add to wiki" share: its address, its drafts, an NPC's page. */

import type { Npc } from 'game-domain/schemas/npc'
import type { WikiView } from 'kithtown/kith/core'
import { wikiQuery } from 'kithtown/kith/core'
import type { WikiStart } from 'kithtown/kith/ui/wiki'
import { myPerson } from '../../lib/auth/session'
import { playGamesCopy } from '../../messages/play-games'
import { gameTabPath } from './gameTabs.model'

/** A wiki view's route: the Wiki tab with what is open in it. */
export function wikiPath(gameId: string, view: WikiView): string {
  const query = wikiQuery(view)
  return `${gameTabPath(gameId, 'wiki')}${query && `&${query}`}`
}

/** The same as the router's search. */
export function wikiSearch(view: WikiView): Record<string, string> {
  return { tab: 'wiki', ...Object.fromEntries(new URLSearchParams(wikiQuery(view))) }
}

/** What this reader's unsaved pages in this Game are kept under (`signOutHere` clears them). */
export const wikiDraftsOf = (gameId: string): string => `${myPerson() ?? ''}/${gameId}`

/** An NPC as a wiki page: what the crew might learn, and what its Mediator keeps to themselves. */
export function npcOnWiki(npc: Npc): WikiStart {
  const { name, position, description, keepsake, motto, facts = [] } = npc
  return {
    title: name,
    kind: 'npc',
    about: [position, description].filter(Boolean).join(': '),
    gmNotes: [
      keepsake && playGamesCopy('npcKeepsake', { text: keepsake }),
      motto && playGamesCopy('npcMotto', { text: motto }),
      ...facts
    ]
      .filter(Boolean)
      .join('\n\n'),
    from: playGamesCopy('yourNpc')
  }
}
