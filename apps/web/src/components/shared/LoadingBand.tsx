import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { ChapterBand } from '../atoms/ChapterBand'
import { Ghost } from '../atoms/Ghost'
import { SideGhosts, SkeletonFrame } from '../containers/Skeleton'
import type { LoadingBandShape } from './loadingBand.model'

/**
 * The page's band while its name is still on the way: its colour, its speckle
 * and an empty notch (none on a split sheet), at the height the named band
 * takes, so the page's colour never arrives late or pushes it down. No heading:
 * there is nothing to name.
 */
export function LoadingBand({ tone, acts, split }: LoadingBandShape) {
  return (
    <ChapterBand tone={tone} as="div" measure={PAGE_MEASURE}>
      <span
        className="su-loading-band__name"
        data-acts={acts ? '' : undefined}
        data-split={split ? '' : undefined}
      />
    </ChapterBand>
  )
}

/** The page half on its way: panels headed in the page's own colour. */
export function PanelGhosts({ label }: { label?: string | undefined }) {
  return (
    <SkeletonFrame label={label} className="su-sheet-skeleton__body">
      {[0, 1].map(key => (
        <div key={key} className="su-sheet-skeleton__panel su-ghost-plate">
          <div className="su-sheet-skeleton__head" />
          <Ghost lines={4} />
        </div>
      ))}
    </SkeletonFrame>
  )
}

/**
 * A split page on its way: its band, the colour running on down beside the page
 * as the page's own will (`SplitPage`, a unit's sheet), and ghosts in both
 * halves. The app's shell draws it too, before a script runs.
 */
export function LoadingSplit({
  band,
  label
}: {
  band: LoadingBandShape
  label?: string | undefined
}) {
  return (
    <main aria-busy="true" className="su-sheet-skeleton__split">
      <div className="su-sheet-skeleton__band">
        <LoadingBand {...band} />
      </div>
      <div className="su-page-gutters su-sheet-skeleton__halves">
        <div
          className="su-sheet-skeleton__side"
          // A Campaign page's boxes stand under the page where the halves stack.
          data-under={band.tone === 'play' ? '' : undefined}
        >
          <SideGhosts />
        </div>
        <PanelGhosts label={label} />
      </div>
    </main>
  )
}
