/**
 * useLocatedSheet — the one "yours, a crewmate's, or not found" answer every
 * sheet page gives (`/pilots/$id` and its siblings), pilot, mech, crawler and NPC alike (`SheetView`,
 * `NpcSheetView`).
 *
 * `entities.locate` is what tells them apart: which Game holds the entity, and
 * whether the caller may edit it. It is asked even of an entity this browser
 * holds, because the Game is what the listing beside it is read from, and
 * because "held here" is not "yours" — a copy can outlive its ownership.
 *
 *  - **yours** — held here, and the server does not say otherwise. Another player's, which the
 *    Mediator holds too, is never taken for yours while the server has not answered.
 *  - **listed** — a Game the viewer belongs to lists it: a crewmate's, from
 *    the Game's rows in the replica (`useGameListing`). Whether its
 *    body parses is the page's to say ("Could not show this …").
 *  - **missing** — not yours, not at a table of yours, or nothing at all: one
 *    answer for all three, as `entities.locate` gives a non-member. Signed out
 *    with nothing held is the same answer.
 *  - **offline** — a Game is shared state, and it cannot be read without a
 *    connection.
 *  - **loading** — mid-handshake, still locating, yours on its way into this
 *    browser (`RoomFeed`), the listing on its way, or a row id being
 *    swapped for the canonical app id.
 *
 * A row id is what the Discord bot's sheet links carry, and what links
 * already posted to the retired crew-view URL redirect with. Once located, it
 * is replaced by the canonical app id every other link uses.
 */

import type { LinkProps } from '@tanstack/react-router'
import { useRouter } from '@tanstack/react-router'
import type { EntityKind } from 'game-domain/entityKinds'
import { sheetPath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import { PRODUCT } from 'game-domain/product'
import { useEffect, useMemo } from 'react'
import { useMe } from '../../lib/account/accountApi'
import { useMyPerson } from '../../lib/auth/session'
import type { ServerCrawler, ServerOwnable } from '../../lib/games/gameRoster'
import { areaTitle } from '../../lib/pageTitle'
import { useTabTitle } from '../../lib/useTabTitle'
import { buildSheetCopy } from '../../messages/build-sheet'
import { routesCopy } from '../../messages/routes'
import { gameTabPath } from '../../play/games/gameTabs.model'
import { useGameListing } from '../../replica/gameListing'
import { isAnothers } from '../../replica/replica'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useUnits } from '../../replica/units'
import { useTableRead } from '../../replica/useTable'
import type { GameListing } from './readOnlySheetStore.model'
import { rowAppId } from './readOnlySheetStore.model'
import { useSheetInset } from './sheetInset.model'
import { useSheetModeStore } from './sheetMode.model'
import { useTabbedName } from './sheetTab.model'

type LocatedStatus = 'yours' | 'listed' | 'missing' | 'offline' | 'loading'

/** A listed row of one kind: a crawler is communal, so it has no owner. */
type ListedRow<K extends EntityKind> = K extends 'crawler' ? ServerCrawler : ServerOwnable

/** The listing's rows of one kind. */
function rowsOf<K extends EntityKind>(listing: GameListing, kind: K): readonly ListedRow<K>[] {
  const rows = {
    pilot: listing.pilots,
    mech: listing.mechs,
    crawler: listing.crawlers,
    npc: listing.npcs
  }[kind]
  return rows as readonly ListedRow<K>[]
}

export function useLocatedSheet<K extends EntityKind>(kind: K, id: string) {
  const { status: sync } = useSync()
  const router = useRouter({ warn: false })
  // On a tab of its pilot's sheet the page is the pilot's: its name, its area, its address.
  const inset = useSheetInset() !== null
  // Read | Edit, held for the visit as on every sheet (`sheetMode.model.ts`).
  const editing = useSheetModeStore(s => s.editing)
  const setEditing = useSheetModeStore(s => s.setEditing)
  const sheetMode = useMemo(() => ({ editing, setEditing }), [editing, setEditing])
  const held = useUnits(s => s.get(kind, id))

  const online = sync === 'live'
  const located = useGamesQuery('entities.locate', online ? { kind, id } : 'skip')
  const gameId = located?.gameId ?? null
  const listing = useGameListing(gameId)
  const members = useTableRead('games.members', gameId === null ? 'skip' : { gameId })
  const me = useMe(online)
  const viewerId = useMyPerson()

  // Names the tab after the entity, and follows a rename. The route's `head`
  // can only say "Sheet": it runs once per navigation, and a loader may not
  // read a player entity (`.claude/rules/tanstack-router.md`). One this browser
  // does not hold (a crewmate's) keeps the generic title.
  // A pilot in a Game is titled with it. Every other sheet is the Builder's.
  const name = held === null ? null : kind === 'pilot' ? pilotLabel(held) : held.name
  const inGame = kind === 'pilot' && gameId !== null
  const game = useGamesQuery('games.get', inGame && online ? { gameId } : 'skip')
  // An NPC is the Mediator's prep: its tab says so, not the Builder (MD-02).
  const area = inGame
    ? (game?.name ?? PRODUCT.play)
    : kind === 'npc'
      ? routesCopy('mediatorsKit')
      : PRODUCT.build
  const titled = useTabbedName(name || (kind === 'npc' ? 'NPC' : 'Sheet'))
  useTabTitle(inset ? null : areaTitle(area, titled))

  const canonical = held === null && located ? located.id : id
  useEffect(() => {
    if (canonical === id || inset) return
    void router?.navigate({ to: sheetPath(kind, canonical) as LinkProps['to'], replace: true })
  }, [canonical, id, kind, router, inset])

  const listedRow =
    listing === undefined ? undefined : rowsOf(listing, kind).find(row => rowAppId(row) === id)

  const anothers = held !== null && isAnothers(kind, id, viewerId)

  const status: LocatedStatus =
    held !== null && (located == null ? !anothers : located.mayEdit)
      ? 'yours'
      : !online
        ? sync === 'syncing'
          ? 'loading'
          : sync === 'signedOut'
            ? 'missing'
            : 'offline'
        : located === undefined || canonical !== id
          ? 'loading'
          : located === null
            ? 'missing'
            : located.mayEdit || listing === undefined
              ? 'loading'
              : listedRow !== undefined
                ? 'listed'
                : 'missing'

  return {
    status,
    held,
    located,
    gameId,
    listing,
    /** The listing's row for this entity, when the Game lists it. */
    listedRow,
    members,
    me,
    /** Who the listing names as the viewer: their id as its holders are named. */
    viewerId,
    sheetMode,
    /** The way back from a crewmate's sheet: that Game's Party tab. */
    crew:
      gameId === null
        ? undefined
        : { href: gameTabPath(gameId, 'party'), label: buildSheetCopy('theCrew') }
  }
}
