/**
 * Per-surface Change Log provenance tags (ADR-022).
 *
 * `units.update` / `.transfer` take a `ChangeMeta`, so a Push in Play
 * reads as a transaction in the Change Log, never as someone typing in a box,
 * and the drawer's transaction badge can render.
 *
 * These constants declare the tag once per surface rather than re-typed at
 * ~50 call sites, where it would drift. That holds because the parameter is
 * **required**: an optional one would let a call site fall back to the
 * `manual`/`unknown` default without anything failing. Pick by the surface's
 * enforcement mode (ADR-021),
 * not by what the patch happens to touch:
 *
 * - **Guided Play** (Play) and **Guided Creation**
 *   (Wizard) run enforced lifecycle transactions → `transaction`.
 * - **Free Edit** (Live Sheet) edits state directly → `manual`, or `override`
 *   when pinning a quantitative cap.
 *
 * With one recorded exception: a handful of sanctioned Live-Sheet controls run a
 * real transaction (the crawler economy, bay Repair, per-card repair) and tag
 * `LIVE_SHEET_TXN`. That list is closed and lives in
 * `docs/ARCHITECTURE.md#live-sheet` — do not add to it here.
 */
import type { ChangeLogKind } from 'game-domain/schemas/changeLog'

/**
 * The provenance every op carries (ADR-022, ADR-063): its `kind` and the
 * surface it came from. Both are required, and so is the parameter that
 * carries them, so a forgotten tag is a compile error rather than a row that
 * reads as a hand edit.
 */
export type ChangeMeta = {
  kind: ChangeLogKind
  source: string
}

/**
 * Guided Play (ADR-051): an enforced lifecycle transaction (a vital's − / +,
 * use a system, Push, Vent, apply a Downtime step, a roll on the Game's log).
 * Rows the retired Dashboard wrote carry `source: 'dashboard'`.
 */
export const PLAY_TXN: ChangeMeta = { kind: 'transaction', source: 'play' }

/**
 * A Play toast's Undo writing a number back (r3 B2): the same transaction,
 * with a source the table's events read to mark the line as taken back
 * (`rooms/game/eventLines.ts`'s `UNDO_SOURCE`).
 */
export const PLAY_UNDO: ChangeMeta = { kind: 'transaction', source: 'play-undo' }

/**
 * A Play transaction that names what it was for, so the Change Log can say
 * what spent the points ("From Play · Squeeze It In", r3 B4). The name rides
 * after the surface in `source` (`play:<name>`): the op's shape is unchanged,
 * and a reader that wants only the surface takes what is before the colon.
 */
export function playTxn(did: string): ChangeMeta {
  return { kind: 'transaction', source: `${PLAY_TXN.source}:${did}` }
}

/** Guided Creation — an enforced creation-time transaction. */
export const WIZARD_TXN: ChangeMeta = { kind: 'transaction', source: 'wizard' }

/** Free Edit — a direct hand edit of entity state. */
export const LIVE_SHEET_MANUAL: ChangeMeta = { kind: 'manual', source: 'live-sheet' }

/**
 * A Live Sheet edit made for something the sheet names, so the Change Log
 * says what spent the points ("For Zoom Optics", r5 C9): `live-sheet:<name>`,
 * as `playTxn` names Play's.
 */
export function liveSheetFor(did: string): ChangeMeta {
  return { kind: 'manual', source: `${LIVE_SHEET_MANUAL.source}:${did}` }
}

/**
 * A removed part put into the Mech's Cargo from its toast ("Store it"): a hand
 * edit said apart, so the Change Log knows the removal it follows (`heldByLater`).
 */
export const SHEET_STORED: ChangeMeta = { kind: 'manual', source: 'live-sheet-stored' }

/**
 * A part fitted from the crawler's Storage Bay, or sent back there: one change
 * in two logs, so neither half is ever taken back alone (`useSheetUndo`).
 */
export const SHEET_FITTED: ChangeMeta = { kind: 'manual', source: 'live-sheet-fitted' }

/**
 * A sheet's Undo taking one change back (r4 E2, E3), from the Change Log's
 * button, Ctrl+Z or "Undo last change": a hand edit whose `source` names the
 * change it reverses (`live-sheet-undo:<change id>`), so the log can say that
 * change is taken back and offer it no second time. `sheetRedo` is that
 * Undo's own Undo: the change stands again.
 */
export const SHEET_UNDO_SOURCE = 'live-sheet-undo'
export const SHEET_REDO_SOURCE = 'live-sheet-redo'

export function sheetUndo(changeId: string): ChangeMeta {
  return { kind: 'manual', source: `${SHEET_UNDO_SOURCE}:${changeId}` }
}

export function sheetRedo(changeId: string): ChangeMeta {
  return { kind: 'manual', source: `${SHEET_REDO_SOURCE}:${changeId}` }
}

/** Free Edit — pinning or reverting a quantitative cap (ADR-022 stat override). */
export const LIVE_SHEET_OVERRIDE: ChangeMeta = { kind: 'override', source: 'live-sheet' }

/**
 * A sanctioned Live-Sheet lifecycle transaction — the crawler economy's Upkeep
 * draw, Deterioration roll, Upgrade and Scrap exchange.
 *
 * `transaction`, because that is what it is: Scrap left the pool by a rule, and
 * a d20 decided the outcome. Tagged `LIVE_SHEET_MANUAL`, the Change Log would
 * read as if the player had typed the numbers in — "who dropped our SP by 5"
 * answered with "somebody hand-edited it", when the honest answer is "failed
 * Upkeep, rolled 14". `source` still says `live-sheet` so the drawer can
 * tell it apart from a Play transaction.
 */
export const LIVE_SHEET_TXN: ChangeMeta = { kind: 'transaction', source: 'live-sheet' }

/**
 * A write the app makes by itself as a sheet opens (a missing companion):
 * nobody pressed anything, so no Undo of this tab's offers it; the Change Log does.
 */
export const SHEET_AUTO: ChangeMeta = { kind: 'transaction', source: 'live-sheet-auto' }

/**
 * Whether an edit's values are one thing done, a payment and what it paid for,
 * and not each its own, as those typed in by hand are. Such an edit is saved
 * whole or not at all where another screen changed one of them (`waitingEdits.ts`).
 */
export const goesTogether = ({ kind, source }: ChangeMeta): boolean =>
  kind === 'transaction' || /^live-sheet[:-]/.test(source)

/**
 * Moving an entity between containers — a Game or the Shelf (ADR-030 §2).
 *
 * A transaction rather than a manual edit: `gameId` is not a field somebody
 * types, it is the outcome of an enforced hand-off, and logging it as a hand
 * edit made "who moved this pilot out of our Game" unanswerable.
 */
export const CONTAINER_MOVE: ChangeMeta = { kind: 'transaction', source: 'container' }
