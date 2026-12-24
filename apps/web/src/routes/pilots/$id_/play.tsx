/**
 * A pilot's retired Play mode — /pilots/:id/play
 *
 * Play is away for now, so its address opens the pilot's sheet
 * (`RetiredPlay`). The app sends it there rather than the Worker's 301
 * (`lib/redirects.ts`), which a browser would keep after Play is back.
 */

import { createFileRoute } from '@tanstack/react-router'
import { SheetSkeleton } from '../../../build/sheet/SheetSkeleton'
import { loadSheet, sheetHead } from '../../../lib/sheetRoute'
import { RetiredPlay } from '../../../play/RetiredPlay'

export const Route = createFileRoute('/pilots/$id_/play')({
  loader: loadSheet,
  head: sheetHead,
  component: RetiredPlayPage,
  pendingComponent: SheetSkeleton
})

function RetiredPlayPage() {
  const { id } = Route.useParams()
  return <RetiredPlay id={id} />
}
