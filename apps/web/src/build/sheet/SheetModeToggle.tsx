/**
 * SheetModeToggle — a sheet's Edit and the door into Play (`sheetMode.model.ts`,
 * ADR-066): one page per unit, read until Edit is pressed. Edit is one button
 * that says what pressing it does, Edit and then Done, never a second thing
 * called "Sheet" beside the Sheet tab. The door (Join session while the
 * pilot's Game has one live, else Open table: glossary §9, r3 H3) opens the
 * pilot's Play mode (`/pilots/:id/play`): a pilot's own, or a mech's assigned
 * pilot's.
 */

import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { sessionDoor, sessionDoorAs } from '../../play/sessionDoor.model'
import { useSessionLive } from '../../play/useSessionLive'
import type { SheetMode } from './sheetMode.model'

type SheetModeToggleProps = {
  /** Read or Edit, where the viewer may write; null prints Play alone. */
  mode: SheetMode | null
  /** Opens Play for this pilot, where there is one to play. */
  play?: {
    name: string
    onPlay: () => void
    /** The pilot's Game, or null solo: its session, live, names the door. */
    gameId?: string | null
  }
}

export function SheetModeToggle({ mode, play }: SheetModeToggleProps) {
  const live = useSessionLive(play?.gameId)
  // In no Game there is no table to open: the door says Play solo (r4 C7).
  const solo = play?.gameId == null
  return (
    <>
      {mode !== null && (
        <Button
          size="compact"
          className="su-page-action"
          data-sheet-edit={mode.editing ? 'on' : 'off'}
          onClick={() => mode.setEditing(!mode.editing)}
        >
          {buildSheetCopy(mode.editing ? 'done' : 'edit')}
        </Button>
      )}
      {play && (
        <Button
          size="compact"
          className="su-page-action"
          onClick={play.onPlay}
          aria-label={sessionDoorAs(live, play.name, null, solo)}
        >
          {sessionDoor(live, solo)}
        </Button>
      )}
    </>
  )
}
