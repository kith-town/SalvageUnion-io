/**
 * The table's notices' ties to the page (`TableNotices`): the hand overs this
 * browser dismissed, the strip's measured height and where the focus goes
 * after the turn or an answer, and N's jump to the top notice.
 */

import { useCallback, useRef } from 'react'
import { NOTICES_RESIZED, YOUR_TURN_ID } from './tableNotices.model'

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

/** Where the notices answered are remembered, so a reload does not bring them back. */
const HEARD = 'su-notices-heard'

/**
 * Notices this browser has dismissed or pressed Got it on, by key: a set that
 * outlives the tab, the oldest dropped. `list` keeps the two apart.
 */
export function heardNotices(list: 'dismissed' | 'acknowledged'): {
  keys: ReadonlySet<string>
  add: (key: string) => void
} {
  const at = `${HEARD}:${list}`
  const keys = new Set<string>()
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(at) ?? '[]')
    if (Array.isArray(kept)) for (const key of kept) if (typeof key === 'string') keys.add(key)
  } catch {
    // Storage is off or unreadable: nothing is remembered.
  }
  const keep = () => {
    try {
      localStorage.setItem(at, JSON.stringify([...keys].slice(-40)))
    } catch {
      // Storage is off: they are remembered for this tab alone.
    }
  }
  return {
    keys,
    add: key => {
      keys.add(key)
      keep()
    }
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
      window.dispatchEvent(new Event(NOTICES_RESIZED))
      return
    }
    const publish = () => {
      root.style.setProperty('--su-table-notices-h', `${node.getBoundingClientRect().height}px`)
      window.dispatchEvent(new Event(NOTICES_RESIZED))
    }
    observer.current = new ResizeObserver(publish)
    observer.current.observe(node)
    publish()
  }, [])
}

/** Where the focus last stood in the action list (r7 A7): where an answer sends it back. */
let lastInActions: HTMLElement | null = null

/** Note the focus standing in the action list (`useFindKey`). */
export function noteActionFocus(target: EventTarget | null): void {
  if (target instanceof HTMLElement && target.closest('[data-action-key]') !== null) {
    lastInActions = target
  }
}

const usable = (el: HTMLElement | null): el is HTMLElement =>
  el?.isConnected === true && el.closest('[hidden]') === null && !(el as HTMLButtonElement).disabled

/**
 * After End my turn, Accept or Decline (r5 A17, r7 A7): focus goes back to
 * where it stood in the action list, else to the open action's own first
 * control, else to the first action's Use on a Play screen, else to the page's content, never the body.
 */
export function focusTheActions(): void {
  if (usable(lastInActions)) {
    lastInActions.focus()
    return
  }
  const uses = [
    ...document.querySelectorAll<HTMLElement>('[data-action-key] button:not([disabled])')
  ].filter(button => button.closest('[hidden]') === null)
  // The Moment first: from `xl` it comes after the list.
  const use = uses.find(button => button.closest('[data-play-moment]') !== null) ?? uses[0]
  ;(use ?? document.getElementById('main-content'))?.focus()
}

/** N on a Play screen (r7 A7): onto the top notice's first answer; false when it has none. */
export function focusTopNotice(): boolean {
  const first = [
    ...document.querySelectorAll<HTMLElement>('[data-table-notice] button:not([disabled])')
  ].find(button => button.closest('[hidden]') === null)
  first?.focus()
  return first !== undefined
}

/** "Skip to your turn" (r5 A17): onto the turn's End my turn. */
export function focusYourTurn(): void {
  document.querySelector<HTMLElement>(`#${YOUR_TURN_ID} button:not([disabled])`)?.focus()
}
