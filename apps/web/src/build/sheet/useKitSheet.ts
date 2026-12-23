/** The shared sheet layout (`st-sheet`): loading it, and whether its sticky bar shows. */

import { useEffect, useState } from 'react'
import { kitSheet } from '../../lib/kitSheet'

/**
 * True while the shared sheet layout (`st-sheet`) shows its sticky bar: the
 * strip has scrolled away. The element reflects it as its `compact` attribute.
 */
export function useCompact(sheet: HTMLElement | null): boolean {
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    if (!sheet) return
    const read = () => setCompact(sheet.hasAttribute('compact'))
    read()
    const observer = new MutationObserver(read)
    observer.observe(sheet, { attributes: true, attributeFilter: ['compact'] })
    return () => observer.disconnect()
  }, [sheet])
  return compact
}

/** Loads `st-sheet` once, off the app's entry chunk (its Lit stays in its own). */
export function useKitSheet(): void {
  useEffect(() => {
    void kitSheet()
  }, [])
}
