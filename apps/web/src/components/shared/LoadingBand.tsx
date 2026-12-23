import type { ReactNode } from 'react'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { ChapterBand } from '../atoms/ChapterBand'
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

/**
 * A split page on its way: its band, and the colour running on down beside the
 * page as the page's own will (`SplitPage`, a unit's sheet). The app's shell
 * draws it with nothing in it yet.
 */
export function LoadingSplit({ band, children }: { band: LoadingBandShape; children?: ReactNode }) {
  return (
    <main aria-busy="true" className="su-sheet-skeleton__split">
      <div className="su-sheet-skeleton__band">
        <LoadingBand {...band} />
      </div>
      <div className="su-page-gutters su-sheet-skeleton__halves">
        <div className="su-sheet-skeleton__side" />
        <div className="su-sheet-skeleton__body">{children}</div>
      </div>
    </main>
  )
}
