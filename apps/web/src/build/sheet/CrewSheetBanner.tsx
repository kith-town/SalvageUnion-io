/**
 * CrewSheetBanner — a crewmate's sheet, read-only, with the caution banner
 * over its name that says why (`SheetView`, `NpcSheetView`). For a player's
 * Mediator it has the way into editing it, and out again.
 *
 * Saying WHY it is read-only matters more than saying that it is: a player
 * who cannot edit a crewmate's pilot should read that as the rule of the
 * table, not as something broken.
 */

import type { EntityKind } from 'game-domain/entityKinds'
import type { ReactNode } from 'react'
import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import { BANNER_LINE, READ_ONLY_BANNER, SheetBannerContext } from './readOnlyBanner.model'

const WHY: Record<EntityKind, string> = {
  pilot: buildSheetCopy('whyCrewmateSheet'),
  mech: buildSheetCopy('whyCrewmateSheet'),
  crawler: buildSheetCopy('whyCrewCrawler'),
  npc: buildSheetCopy('whyCrewmateNpc')
}

export function CrewSheetBanner({
  kind,
  unassigned = false,
  assign,
  gmEdit,
  children
}: {
  kind: EntityKind
  /** A pilot or mech assigned to nobody: no crewmate holds it (MD-23). */
  unassigned?: boolean
  /** An unassigned one's Assign to me, in the banner that says so (r6 C8). */
  assign?: ReactNode
  /** For the player's Mediator: whether they are editing it, and the press that starts and ends it. */
  gmEdit?: { editing: boolean; set: (editing: boolean) => void } | undefined
  children: ReactNode
}) {
  return (
    <SheetBannerContext.Provider
      value={
        <div
          role="note"
          aria-label={buildSheetCopy(gmEdit?.editing ? 'mediatorEdit' : 'readOnlyCrewSheet')}
          // Its gutter is `.su-sheet-gutter`.
          className="su-sheet-gutter"
          style={READ_ONLY_BANNER}
        >
          <div style={BANNER_LINE}>
            <span>
              {gmEdit
                ? buildSheetCopy(gmEdit.editing ? 'editingAsMediator' : 'whyMediatorMayEdit')
                : unassigned
                  ? buildSheetCopy('readOnlyUnassignedSheet')
                  : WHY[kind]}
            </span>
            {unassigned && assign}
            {gmEdit && (
              <Button size="compact" onClick={() => gmEdit.set(!gmEdit.editing)}>
                {buildSheetCopy(gmEdit.editing ? 'done' : 'mediatorEdit')}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {children}
    </SheetBannerContext.Provider>
  )
}
