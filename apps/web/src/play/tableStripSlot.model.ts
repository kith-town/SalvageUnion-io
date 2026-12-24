/**
 * Where a page keeps the strip of notices (`TableNotices`): a page with a
 * docked bar at its foot (a builder, `WizShell`) gives it a place on the bar.
 */

import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

let foot: HTMLElement | null = null

/** The docked bar's ref: its place for the strip as it mounts, null as it goes. */
export function setTableStripFoot(node: HTMLElement | null): void {
  if (node === foot) return
  foot = node
  for (const listener of listeners) listener()
}

const current = () => foot
const none = () => null

/** The docked bar's place for the strip, or null on a page with none. */
export function useTableStripFoot(): HTMLElement | null {
  return useSyncExternalStore(subscribe, current, none)
}
