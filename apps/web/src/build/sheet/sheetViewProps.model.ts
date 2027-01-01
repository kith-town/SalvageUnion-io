import type { UnitsStore } from '../../replica/units'
/**
 * Shared props contract for the three per-kind sheet views.
 * Sheet.tsx keeps the store subscription and composition resolution; views
 * receive resolved data + narrow write surfaces so they re-render on their
 * props, not on unrelated store writes.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import type { UnitsState } from '../../replica/units'
import type { SheetComposition } from './composition.model'
import type { LinkedSheet, LiveSheetSegment } from './LiveSheet'
import type { OwnerOf } from './unitOwners.model'

/**
 * A linked unit the viewer may not read — on a public sheet, an assignment
 * whose far end is not published itself (`publicSheet.get` serves its kind and
 * nothing else). The rail shows "Mech · not shared" in its slot: no name, no vitals,
 * no way in. `name` is set only for a published unit whose body this app
 * cannot render. `key` is a render key, not an id.
 */
export type WithheldUnit = { key: string; kind: EntityRef['type']; name?: string }

/**
 * The sheet's chapter band, past its title: the band's controls
 * (Read | Edit, the Starter Set's "Sign in to make a copy" / "Make a copy"),
 * in its top-right corner.
 */
export type SheetBand = {
  actions?: ReactNode
  /** Edit | Done alone: what the condensed bar keeps of `actions`, beside the sheet's tabs. */
  edit?: ReactNode
  /** The Game the unit is in: a GAME relation chip on the band, linking to its page. */
  game?: { name: string; href: string } | undefined
  /** On a tab of its pilot's sheet: its own page. */
  page?: string | undefined
}

export type SheetViewCommonProps = {
  band: SheetBand
  composition: SheetComposition
  /** Top-bar trailing actions; undefined on read-only sheets. */
  actions: ReactNode
  segments?: LiveSheetSegment[]
  /** A pilot's: the tabs that show their mech, crawler and companions. */
  linkedSheets?: readonly LinkedSheet[]
  editable: boolean
  readOnly: boolean
  /**
   * The viewer may write this sheet, in
   * Read as in Edit, so session state (a mech's SP, EP and Heat) is live in
   * Read. False on a public, crewmate's or Starter Set sheet.
   */
  liveInRead?: boolean
  /** The viewer may assign and unassign its linked units: not a Mediator editing a player's sheet. */
  wires?: boolean | undefined
  /** Who holds each unit in the Game (`unitOwners.model.ts`); absent outside one. */
  ownerOf?: OwnerOf
  /**
   * The viewer may not write the Game's crawler (a player: the Mediator keeps
   * it, ADR-038 §5). Closes the cargo moves and scrap draws that would write
   * it from a pilot's or mech's own sheet; `readOnly` still governs the rest.
   */
  crawlerReadOnly: boolean
  /** Injectable store hook, forwarded to body sheets/controls. */
  store: UnitsStore
  storeState: UnitsState
  /**
   * Whether this sheet's own store holds the entity — i.e. it is one the viewer
   * may edit, and a link drawn out of it is theirs to undraw. False for a
   * crewmate's pilot or mech resolved through the sheet's lookup alone.
   */
  holds: (kind: EntityRef['type'], id: string) => boolean
  /** Where a linked unit's View goes; `undefined` renders no View at all. */
  hrefFor: (kind: EntityRef['type'], id: string) => string | undefined
  /** Related units to name without reading (public sheets); usually empty. */
  withheld: readonly WithheldUnit[]
  /** Persist a partial patch on the sheet's own entity (fire-and-forget). */
  patch: SheetPatch
}

/** Fields a sheet patch may set on its own entity. */
type SheetPatchFields = Partial<Pilot> & Partial<Mech> & Partial<Crawler>

/**
 * Persist a partial patch on the sheet's own entity (fire-and-forget).
 *
 * Accepts either a plain fields object, or an updater `(current) => fields`
 * that receives the FRESHEST store record. Array edits (loadout, abilities,
 * weapons) MUST use the updater form: `store.update` awaits the server commit
 * before it re-renders, so computing `[...prop.array, x]` from the render-time
 * prop races on rapid clicks and silently drops a selection. The updater reads
 * live in-memory state instead (same guard as PilotLiveSheet's `toggleUsed`).
 */
export type SheetPatch = (
  input: SheetPatchFields | ((current: Pilot | Mech | Crawler) => SheetPatchFields)
) => void
