/**
 * Where a reader was when a search shortcut took them to the bar's field: the
 * field is at the page's top, so Ctrl+K scrolls a long page away from under
 * them. Escape there puts back the scroll and the focus. One place for the
 * page, so the shortcut pressed before search has mounted
 * (`islands.client.ts`) is undone by the search that mounts for it.
 */
type Place = { focus: Element | null; left: number; top: number }

let place: Place | null = null

/** Remember where the reader is, before the shortcut moves them. */
export function keepSearchPlace(field: Element): void {
  if (document.activeElement === field) return
  place = { focus: document.activeElement, left: window.scrollX, top: window.scrollY }
}

/** They went on from the field by themselves: there is nowhere to go back to. */
export function dropSearchPlace(): void {
  place = null
}

/** Put the reader back where the shortcut found them; false where it did not bring them. */
export function returnToSearchPlace(): boolean {
  if (!place) return false
  const { focus, left, top } = place
  place = null
  if (focus instanceof HTMLElement && focus !== document.body && focus.isConnected) {
    focus.focus({ preventScroll: true })
  } else if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
  window.scrollTo({ left, top, behavior: 'instant' })
  return true
}
