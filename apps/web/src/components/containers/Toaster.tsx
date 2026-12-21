// eslint-disable-next-line react-refresh/only-export-components
export { toast } from './toast'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Toaster } from './KitToaster'

/**
 * Who places the document's one toaster: every mounted `ToasterMount`, in
 * mount order; the first places it, the rest wait their turn.
 */
let mounts: readonly symbol[] = []
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const setMounts = (next: readonly symbol[]) => {
  mounts = next
  for (const listener of listeners) listener()
}
const firstMount = () => mounts[0]
const noMount = () => undefined

/**
 * Asks for the document's one `Toaster` (chrome K5). The app's
 * root and each SRD island that toasts (a roll) render this; the first mounted
 * puts the region in (`toast.ts`, which loads the kit's toaster then) and
 * places the toasts (`KitToaster`); the rest wait, so a page with three
 * islands still has one region. When the one placing them unmounts, the next
 * in line takes it over.
 */
export function ToasterMount() {
  const [id] = useState(() => Symbol('toaster'))
  const first = useSyncExternalStore(subscribe, firstMount, noMount)
  useEffect(() => {
    setMounts([...mounts, id])
    return () => setMounts(mounts.filter(m => m !== id))
  }, [id])
  return first === id ? <Toaster /> : null
}
