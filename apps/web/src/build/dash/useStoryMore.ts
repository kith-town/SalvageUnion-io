/**
 * The strip's About is cut to a few lines; its More goes to the Story tab,
 * where it reads whole, so the strip never grows under a finger. Undefined
 * where the sheet has no tabs (one on its pilot's tab): More opens it in place.
 */

import { useRouter } from '@tanstack/react-router'
import { useContext } from 'react'
import { SheetTabGoContext } from '../sheet/sheetTab.model'

export function useStoryMore(): (() => void) | undefined {
  const router = useRouter({ warn: false })
  const go = useContext(SheetTabGoContext)
  if (!go || !router) return undefined
  const { path } = go
  return () =>
    void router.navigate({ to: path, search: { tab: 'story' }, resetScroll: false } as never)
}
