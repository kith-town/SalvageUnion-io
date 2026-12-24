/**
 * The table's notices' ties to the page (`TableNotices`): the hand overs this
 * browser dismissed, the strip's measured height and where the focus goes
 * after the turn or an answer, and N's jump to the top notice.
 */

import { useCallback, useRef } from 'react'

/** Where a dismissed hand over is remembered: it stays news for days, a tab does not. */
const ROLE_SEEN = 'su-role-notice-seen'

/** The hand overs this browser has dismissed, by event id. */
export function seenRoles(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(ROLE_SEEN) ?? '[]')
    return Array.isArray(kept) ? kept.filter(id => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function rememberRole(id: string): void {
  try {
    localStorage.setItem(ROLE_SEEN, JSON.stringify([...seenRoles(), id].slice(-20)))
  } catch {
    // Storage is off: the notice is dismissed for this tab alone.
  }
}

/**
 * Says the notices' height changed (Play's frame fills the window below them)
 * and publishes it as `--su-table-notices-h`: at the window's foot they stand
 * over the page, whose end keeps that much room (`screens.css`).
 */
export function useNoticesHeight() {
  const observer = useRef<ResizeObserver | null>(null)
  return useCallback((node: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    const root = document.documentElement
    if (node === null || typeof ResizeObserver === 'undefined') {
      root.style.removeProperty('--su-table-notices-h')
      return
    }
    const publish = () => {
      root.style.setProperty('--su-table-notices-h', `${node.getBoundingClientRect().height}px`)
    }
    observer.current = new ResizeObserver(publish)
    observer.current.observe(node)
    publish()
  }, [])
}
