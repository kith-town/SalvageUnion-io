/**
 * A Game page's tabs: the one tab row every campaign page shares across the
 * Kith Framework family (Overview, Party, the Mediator's Prep, Wiki, Safety, and
 * Kith.town's last), drawn in SU's own look in the header, over the page. Each tab is its own address
 * (`?tab=party`), so a tab can be linked and the browser's Back walks them.
 * The page with no `tab` is Overview, so every old link to a Game still lands
 * where it did; the Overview tab itself names `?tab=overview`, because the
 * router counts a link with no search as open on every tab of the page.
 */

import { gamePath } from 'game-domain/entityKinds'
import { playGamesCopy } from '../../messages/play-games'
import { playKithCopy } from '../../messages/play-kith'

export const GAME_TABS = ['overview', 'party', 'prep', 'wiki', 'safety', 'kith'] as const

export type GameTab = (typeof GAME_TABS)[number]

/** What two tabs were called before, so a link kept from then still opens them. */
const OLD_NAMES: Readonly<Record<string, GameTab>> = { crew: 'party', table: 'prep' }

/** The tab a `?tab=` value names; anything else (none, or a mistyped one) is Overview. */
export function parseGameTab(value: unknown): GameTab {
  if (typeof value === 'string' && Object.hasOwn(OLD_NAMES, value))
    return OLD_NAMES[value] ?? 'overview'
  return GAME_TABS.find(tab => tab === value) ?? 'overview'
}

/** A tab's address: the Game's page with its `?tab=`. */
export function gameTabPath(gameId: string, tab: GameTab): string {
  return `${gamePath(gameId)}?tab=${tab}`
}

/** A tab's words, each key said whole so the copy catalogue sees it. */
export function tabLabel(tab: GameTab): string {
  if (tab === 'party') return playGamesCopy('party')
  if (tab === 'prep') return playGamesCopy('prep')
  if (tab === 'wiki') return playGamesCopy('tabWiki')
  if (tab === 'safety') return playGamesCopy('tabSafety')
  if (tab === 'kith') return playKithCopy('kith')
  return playGamesCopy('tabOverview')
}
