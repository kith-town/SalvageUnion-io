/** The sheet's own keys: Ctrl+Z and Redo, wherever no text field has its own. */

import { useEffect, useRef } from 'react'

/**
 * A key press that belongs to a text field's own undo, never the sheet's. A
 * picker's search box with nothing in it has nothing of its own to undo, so
 * there Ctrl+Z takes back the part just added (r5 C1, C5).
 */
const typing = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) &&
  !(
    target instanceof HTMLInputElement &&
    target.value === '' &&
    target.closest('.su-searcher__search') !== null
  )

/** What a key press asks of the sheet: Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo. */
export function sheetKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>
): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  return null
}

/**
 * Hears Ctrl+Z (Cmd+Z), Ctrl+Shift+Z and Ctrl+Y while `on`, anywhere on the page but
 * in a text field, which keeps its own.
 */
export function useHistoryKeys(on: boolean, press: (asked: 'undo' | 'redo') => void): void {
  const latest = useRef(press)
  latest.current = press
  useEffect(() => {
    if (!on) return undefined
    const onKey = (event: KeyboardEvent) => {
      const asked = sheetKey(event)
      if (asked === null || event.defaultPrevented || typing(event.target)) return
      event.preventDefault()
      latest.current(asked)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [on])
}
