/**
 * SheetSkeleton — a sheet page (`/pilots/:id`, …) while the entity store
 * hydrates: the kind's own band, then its two halves (`LiveSheet`), the colour
 * running down beside the page with the vitals' boxes on it, and two panels
 * headed in the kind's colour, so the swap to the real one doesn't shift the
 * page. The kind is the address's (`loadingBandAt`), as the shell's own band
 * before the app boots; an address that doesn't tell it (a companion's) waits on
 * the panels alone.
 */

import { LoadingBand, LoadingSplit, PanelGhosts } from '../../components/shared/LoadingBand'
import { loadingBandAt } from '../../components/shared/loadingBand.model'
import { buildSheetCopy } from '../../messages/build-sheet'

export function SheetSkeleton() {
  const band = loadingBandAt(window.location.pathname)
  const label = buildSheetCopy('theSheet')
  if (band?.split) return <LoadingSplit band={band} label={label} />
  return (
    <main aria-busy="true">
      {band && (
        <div className="su-sheet-skeleton__band">
          <LoadingBand {...band} />
        </div>
      )}
      <div className="su-page-gutters">
        <PanelGhosts label={label} />
      </div>
    </main>
  )
}
