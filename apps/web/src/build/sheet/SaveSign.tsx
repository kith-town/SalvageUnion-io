/**
 * A sheet's quiet answer to its own writes (K18): nothing while a save is
 * quick, which is nearly always; "Saving…" once one has been on its way for
 * a moment (a slow connection), and "Saved" briefly when that one lands. A
 * refused write says so in its own toast (K5), so the sign just leaves.
 * Its words are the Game plan's (`AutosavedText`). It reads the tab's latest
 * write to a unit, which on a sheet is the sheet's own (`LiveSheet`).
 */

import { useEffect, useState } from 'react'
import { capsLabel } from '../../components/index'
import { playGamesCopy } from '../../messages/play-games'
import { useLatestWrite } from '../../replica/unsaved'

/** How long a save may take before the sign says it is saving. */
const SLOW_SAVE_MS = 700
/** How long "Saved" stays after a slow save lands. */
const SAVED_SIGN_MS = 2000

const CAPS = capsLabel({ size: 'badge' })

export function SaveSign() {
  const state = useLatestWrite()
  const [shown, setShown] = useState<'saving' | 'saved' | null>(null)
  useEffect(() => {
    if (state === 'saving') {
      const timer = setTimeout(() => setShown('saving'), SLOW_SAVE_MS)
      return () => clearTimeout(timer)
    }
    if (state === 'saved') {
      setShown(was => (was === 'saving' ? 'saved' : null))
      const timer = setTimeout(() => setShown(null), SAVED_SIGN_MS)
      return () => clearTimeout(timer)
    }
    setShown(null)
    return undefined
  }, [state])
  return (
    // Empty, it stands out of the band's row (`su-sr-only`), so it takes no gap.
    <span role="status" className={shown === null ? 'su-sr-only' : CAPS}>
      {shown === 'saving'
        ? playGamesCopy('planSaving')
        : shown === 'saved'
          ? playGamesCopy('planSaved')
          : ''}
    </span>
  )
}
