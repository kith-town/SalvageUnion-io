/**
 * ChangeType — in Edit, the act beside a crawler's TYPE stamp: it opens the
 * type picker, whose own confirm step says that the type's crew lead resets.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import { lazy, Suspense, useState } from 'react'
import { Button } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { UnitsState } from '../../replica/units'

/** The picker, a chunk of its own: fetched when it first opens. */
const CrawlerTypeEditModal = lazy(() =>
  import('../crawler/CrawlerTypeEditModal').then(m => ({ default: m.CrawlerTypeEditModal }))
)

export function ChangeType({ crawler, storeState }: { crawler: Crawler; storeState: UnitsState }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="compact" onClick={() => setOpen(true)}>
        {buildSheetCopy(crawler.type ? 'changeType' : 'chooseType')}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <CrawlerTypeEditModal
            open
            onClose={() => setOpen(false)}
            crawler={crawler}
            storeState={storeState}
          />
        </Suspense>
      )}
    </>
  )
}
