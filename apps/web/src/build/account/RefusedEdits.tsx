/**
 * The edits made offline that could not be saved, over whatever screen the
 * player is on once they are back live: mounted once, in the root route. Its
 * dialog loads only when there is one to show.
 */

import { lazy, Suspense, useState } from 'react'
import { useRefusedEdits } from '../../replica/refusedEdits'
import { useSync } from '../../replica/syncContext'

const RefusedEditsDialog = lazy(() =>
  import('./RefusedEditsDialog').then(m => ({ default: m.RefusedEditsDialog }))
)

export function RefusedEdits() {
  const edits = useRefusedEdits()
  const { status } = useSync()
  // Here and not in the dialog, which goes while the connection is away: closed, it stays closed.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  if (status !== 'live' || edits.length === 0) return null
  return (
    <Suspense fallback={null}>
      <RefusedEditsDialog
        edits={edits}
        open={edits.some(edit => !closed.has(edit.op.id))}
        onClose={() => setClosed(new Set(edits.map(edit => edit.op.id)))}
      />
    </Suspense>
  )
}
