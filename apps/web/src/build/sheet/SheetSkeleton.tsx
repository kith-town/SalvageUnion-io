/**
 * SheetSkeleton — a sheet page (`/pilots/:id`, …) while the entity store
 * hydrates: the kind's own band, then for a unit its two halves (`LiveSheet`),
 * the colour running down beside the page with the vitals' boxes on it, or for
 * a built NPC the paper strip its vitals stand on; and two panels headed in the
 * kind's colour, so the swap to the real one doesn't shift the page. The kind is
 * the address's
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
  const split = band?.split ?? false
  const panels = (
    <div className="su-sheet-skeleton__body">
      <PanelGhost />
      <PanelGhost />
    </div>
  )
  return (
    <main aria-busy="true" className={split ? 'su-sheet-skeleton__split' : undefined}>
      {band && (
        <div className="su-sheet-skeleton__band">
          <LoadingBand {...band} />
        </div>
      )}
      <div className="su-page-gutters">
        <SkeletonFrame label={buildSheetCopy('theSheet')}>
          {split ? (
            <div className="su-sheet-skeleton__halves">
              <div className="su-sheet-skeleton__side">
                <div className="su-sheet-skeleton__box" />
                <div className="su-sheet-skeleton__box" />
                <div className="su-sheet-skeleton__box" />
              </div>
              {panels}
            </div>
          ) : (
            <>
              <div className="su-sheet-skeleton__strip">
                <Ghost className="su-sheet-skeleton__label" />
                <Ghost className="su-sheet-skeleton__label" />
                <Ghost className="su-sheet-skeleton__label" />
              </div>
              {panels}
            </>
          )}
        </SkeletonFrame>
      </div>
    </main>
  )
}
