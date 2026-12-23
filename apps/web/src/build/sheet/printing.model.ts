/**
 * Whether the page is going to paper (r4 E9): a sheet prints its Read view
 * whichever tab it is on, so Edit's dashed boxes, "+ Add" and bare fields
 * never reach a printout.
 *
 * Both signals are heard: `beforeprint` / `afterprint` (the browser's own
 * Print, and the sheet's "⋯"), and the `print` media query, which is what a
 * print preview and the suite's print-media check flip. The switch is made
 * synchronously (`flushSync`): the browser lays the page out for paper as
 * soon as `beforeprint` returns. One value for the page, so what that switch
 * mounts (a sheet's tab drawn for paper alone) reads it from its first draw.
 */

import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

let printing = false
const readers = new Set<() => void>()

function set(next: boolean) {
  if (printing === next) return
  printing = next
  flushSync(() => {
    for (const read of [...readers]) read()
  })
}
const before = () => set(true)
const after = () => set(false)
const onMedia = (event: MediaQueryListEvent) => set(event.matches)

/** Stops hearing the browser; null while nobody reads. */
let hush: (() => void) | null = null

function listen(): () => void {
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null
  window.addEventListener('beforeprint', before)
  window.addEventListener('afterprint', after)
  media?.addEventListener?.('change', onMedia)
  return () => {
    window.removeEventListener('beforeprint', before)
    window.removeEventListener('afterprint', after)
    media?.removeEventListener?.('change', onMedia)
  }
}

function subscribe(read: () => void): () => void {
  readers.add(read)
  hush ??= listen()
  return () => {
    readers.delete(read)
    if (readers.size > 0) return
    hush?.()
    hush = null
    printing = false
  }
}

export const usePrinting = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => printing,
    () => false
  )
