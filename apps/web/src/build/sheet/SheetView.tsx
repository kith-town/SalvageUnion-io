/**
 * SheetView — a sheet route's page body (`/pilots/$id`, `/mechs/$id`,
 * `/crawlers/$id`), minus the router: the one way to view a pilot, mech or
 * crawler, whoever holds it.
 *
 * One address per entity, and what it renders depends on who is looking:
 *
 *  - **Yours to edit, and in this browser** — the editable live sheet, from the
 *    local store. In a Game it also reads the Game's listing (`others`), so its
 *    rail shows assignments to crewmates' entities this browser does not cache:
 *    your crawler's whole crew, the crewmate's mech flying your pilot.
 *  - **Readable but not yours** — a crewmate's pilot or mech, an unassigned
 *    pre-gen, and for a player the Game's crawler, which is the Mediator's
 *    (ADR-038 §5) — the same `<Sheet>`, read-only, from a store built out of
 *    `useGameListing` (`readOnlySheetStore.model.ts`). Every body and link in
 *    the Game is in it, so the sheet shows their mech and crawler, and the query
 *    is reactive, so it stays current as they play. Nothing is adopted into the
 *    entity store: a crewmate's sheet there would be an editor whose every save
 *    the server refuses (ADR-037).
 *    A pilot's or mech's Mediator has Mediator edit in its banner, which opens
 *    the local copy's fields to them (`gmEdit`); the Game logs what they change
 *    as theirs.
 *  - **Neither** — not found, the same answer as no such entity.
 *
 * `useLocatedSheet` tells these apart, as it does for an NPC (`NpcSheetView`).
 *
 * `games.get` says whether the caller runs that Game's table, which is who
 * writes its crawler (ADR-038 §5). On a player's own sheet the cargo moves and
 * scrap draws that would write it are closed (`crawlerReadOnly`) rather than
 * left to half-land when the server refuses them.
 *
 * Lives here rather than in the route file so that file exports nothing but
 * `Route` (`routes/__tests__/routeExports.test.ts`).
 */

import { containerOf } from 'game-domain/container'
import type { SheetKind } from 'game-domain/entityKinds'
import { gamePath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import type { ReactNode } from 'react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { readLastGame } from '../../lib/accountHint'
import { localStore } from '../../lib/safeLocalStorage'
import { AssignSelfButton } from '../../play/games/AssignSelfButton'
import { useSettled } from '../../play/useSettled'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { CrewSheetBanner } from './CrewSheetBanner'
import type { EntityLookup } from './composition.model'
import { endGmEditing, setGmEditing, useGmEditing } from './gmEditing.model'
import type { LinkedTab } from './linkedTabs.model'
import { makeReadOnlySheetStore, sheetDataFromListing } from './readOnlySheetStore.model'
import { Sheet } from './Sheet'
import { SheetFallback } from './SheetFallback'
import { useSheetInset } from './sheetInset.model'
import { SheetModeContext } from './sheetMode.model'
import type { OwnerOf } from './unitOwners.model'
import { ownersFromListing } from './unitOwners.model'
import { useAbsences } from './useAbsences'
import { useLocatedSheet } from './useLocatedSheet'

// Opened from a tab: a chunk of its own.
const CompanionSheetView = lazy(() =>
  import('../dash/CompanionSheet').then(m => ({ default: m.CompanionSheetView }))
)

/** Each linked unit is located as its own page would: yours to edit, a crewmate's to read. */
const showLinked = (tab: LinkedTab): ReactNode =>
  tab.shows === 'unit' ? (
    <SheetView kind={tab.kind} id={tab.id} />
  ) : (
    <Suspense fallback={null}>
      <CompanionSheetView hostKind={tab.hostKind} hostId={tab.hostId} partnerId={tab.partnerId} />
    </Suspense>
  )

type SheetViewProps = { kind: SheetKind; id: string }

export function SheetView({ kind, id }: SheetViewProps) {
  const { status: sync } = useSync()
  const { status, held, located, gameId, listing, listedRow, members, viewerId, sheetMode, crew } =
    useLocatedSheet(kind, id)

  // The Game whose crawler this sheet's cargo reaches: the server's answer once
  // it has one, the local copy's until then (a linked crawler shares its
  // container, ADR-037). Closed until the server says the viewer runs it.
  const heldIn = held === null ? null : containerOf(held)
  const tableId = gameId ?? (heldIn?.kind === 'game' ? heldIn.gameId : null)
  const table = useGamesQuery(
    'games.get',
    sync === 'live' && tableId !== null ? { gameId: tableId } : 'skip'
  )
  const crawlerReadOnly = tableId !== null && table?.tableRunner !== true
  // The Game it is in, a GAME chip on the band: named by what this browser last
  // opened until the server answers.
  const [last] = useState(() => readLastGame(localStore()))
  const gameName = table?.name ?? (table === null || last?.id !== tableId ? undefined : last?.name)
  const game =
    tableId !== null && gameName !== undefined
      ? { name: gameName, href: gamePath(tableId) }
      : undefined
  // The chip takes a row on a phone, so the sheet waits to be drawn with it.
  const chipKnown = useSettled(
    tableId === null ||
      gameName !== undefined ||
      table === null ||
      !(sync === 'live' || sync === 'syncing'),
    // Until the unit is held nothing says which Game it is in.
    `${id} ${status}`
  )

  // Who holds each listed pilot and mech: the owner chips on Related units.
  const ownerOf = useMemo<OwnerOf | undefined>(
    () => (listing && members ? ownersFromListing(listing, members, viewerId) : undefined),
    [listing, members, viewerId]
  )

  const store = useMemo(
    () => (listing ? makeReadOnlySheetStore(sheetDataFromListing(listing)) : null),
    [listing]
  )
  const others = useMemo<EntityLookup | undefined>(
    () => (store ? { get: (type, entityId) => store.getState().get(type, entityId) } : undefined),
    [store]
  )

  // A player's pilot or mech, for its Mediator: read until they press Mediator edit.
  const gmEditing = useGmEditing(s => s.ids.includes(id))
  const mayGmEdit = held !== null && located?.gmEdit === true
  const gmEdits = mayGmEdit && gmEditing
  const absences = useAbsences(mayGmEdit ? gameId : null)

  // Yours: the local copy, editable. It opens in Read, and the band's
  // Read | Edit switches (`sheetMode.model.ts`).
  // Its pilot's page says which Game it is in, once.
  const inset = useSheetInset() !== null
  // biome-ignore lint/correctness/useExhaustiveDependencies: leaving this sheet for another ends it
  useEffect(() => (inset ? undefined : endGmEditing), [inset, id])
  if (status === 'yours' && !chipKnown && !inset)
    return <SheetFallback kind={kind} status="loading" />
  if (status === 'yours') {
    return (
      <SheetModeContext.Provider value={sheetMode}>
        {/* Keyed: a field's unsaved words never follow the reader to the next sheet. */}
        <Sheet
          key={id}
          kind={kind}
          id={id}
          others={others}
          crawlerReadOnly={crawlerReadOnly}
          ownerOf={ownerOf}
          game={inset ? undefined : game}
          showLinked={showLinked}
        />
      </SheetModeContext.Provider>
    )
  }
  if (status !== 'listed' || store === null) {
    return (
      <SheetFallback
        kind={kind}
        status={status === 'listed' ? 'loading' : status}
        back={crew}
        signedOut={sync === 'signedOut'}
      />
    )
  }
  if (store.getState().get(kind, id) === null) {
    return <SheetFallback kind={kind} status="unreadable" back={crew} />
  }
  const row = listedRow as { _id?: string; ownerId?: string | null; body?: unknown }
  const unassigned = kind !== 'crawler' && row.ownerId === null
  const player = row.ownerId ?? null
  const out = player !== null && absences.out.includes(player)
  // Kith.town says it for a Campaign that is on it.
  const markOut =
    absences.byHand && player !== null && gameId !== null
      ? (next: boolean) => void absences.mark({ gameId, userId: player, out: next })
      : undefined
  return (
    <CrewSheetBanner
      kind={kind}
      unassigned={unassigned}
      gmEdit={
        mayGmEdit
          ? { editing: gmEdits, set: editing => setGmEditing(id, editing), out, markOut }
          : undefined
      }
      // Claimed in place, no trip Back to the Game's page (r6 C8).
      assign={
        unassigned && tableId !== null && row._id !== undefined ? (
          <AssignSelfButton
            gameId={tableId}
            entityId={row._id}
            appId={id}
            name={pilotLabel(row.body as { callsign?: unknown; name?: unknown })}
          />
        ) : undefined
      }
    >
      {gmEdits ? (
        // Writable with no Read | Edit of its own: the banner's Done is the way out.
        <SheetModeContext.Provider value={null}>
          <Sheet
            key={id}
            kind={kind}
            id={id}
            others={others}
            back={crew}
            gmEdit
            gmRolls={out}
            crawlerReadOnly={crawlerReadOnly}
            ownerOf={ownerOf}
            game={inset ? undefined : game}
            showLinked={showLinked}
          />
        </SheetModeContext.Provider>
      ) : (
        <Sheet
          kind={kind}
          id={id}
          store={store}
          back={crew}
          readOnly
          ownerOf={ownerOf}
          game={inset ? undefined : game}
          showLinked={showLinked}
        />
      )}
    </CrewSheetBanner>
  )
}
