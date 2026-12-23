/**
 * SheetSkeleton — a sheet page (`/pilots/:id`, …) while the entity store
 * hydrates: the kind's own band, the paper strip the vitals stand on, then two
 * panels headed in the kind's colour, at the sizes the sheet takes, so the
 * swap to the real one doesn't shift the page. The kind is the address's
 * (`loadingBandAt`), as the shell's own band before the app boots; an address
 * that doesn't tell it (a companion's) waits without a band.
 *
 * The band holds still; what is under it is the pulsing status.
 */

import { Ghost, SkeletonFrame } from '../../components/index'
import { LoadingBand } from '../../components/shared/LoadingBand'
import { loadingBandAt } from '../../components/shared/loadingBand.model'
import { buildSheetCopy } from '../../messages/build-sheet'

function PanelGhost() {
  return (
    <div className="su-sheet-skeleton__panel">
      <div className="su-sheet-skeleton__head" />
    </div>
  )
}

export function SheetSkeleton() {
  const band = loadingBandAt(window.location.pathname)
  return (
    <main aria-busy="true">
      {band && (
        <div className="su-sheet-skeleton__band">
          <LoadingBand {...band} />
        </div>
      )}
      <div className="su-page-gutters">
        <SkeletonFrame label={buildSheetCopy('theSheet')}>
          <div className="su-sheet-skeleton__strip">
            <Ghost className="su-sheet-skeleton__label" />
            <Ghost className="su-sheet-skeleton__label" />
            <Ghost className="su-sheet-skeleton__label" />
          </div>
          <div className="su-sheet-skeleton__body">
            <PanelGhost />
            <PanelGhost />
          </div>
        </SkeletonFrame>
      </div>
    </main>
  )
}
