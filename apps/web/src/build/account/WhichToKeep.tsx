/**
 * The values changed here and somewhere else too, over whatever screen the
 * player is on once they are live: mounted once, in the root route. What asks
 * loads with the first of them.
 */

import { lazy, Suspense, useState } from 'react'
import { useOpenQuestions } from '../../replica/asideEdits'
import { useSync } from '../../replica/syncContext'

const AskWhichToKeep = lazy(() =>
  import('./AskWhichToKeep').then(m => ({ default: m.AskWhichToKeep }))
)

export function WhichToKeep() {
  const isOpen = useOpenQuestions().length > 0
  const { status } = useSync()
  // Kept from the first question on: it knows which were closed unanswered.
  const [asked, setAsked] = useState(false)
  if (!asked && isOpen && status === 'live') setAsked(true)
  return asked ? (
    <Suspense fallback={null}>
      <AskWhichToKeep />
    </Suspense>
  ) : null
}
