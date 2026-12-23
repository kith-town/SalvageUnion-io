/** How long the page left is held for the next one to come. */
const HELD_MS = 10_000

/**
 * Signed out: on to `to` as a page of its own, so nothing the last player's pages held in
 * memory is left for the next person. Back may bring this one as it was, their unfinished
 * work included: loaded afresh it has none. Held still until then, or a last keystroke
 * would save a draft into the browser just cleared. `stillHere`: the next one never came.
 */
export function leavePage(to: string, replace: boolean, stillHere: () => void): void {
  window.addEventListener('pageshow', event => {
    // Fired as the page first loads too, which may be still to come.
    if (event.persisted) window.location.reload()
  })
  document.body.inert = true
  const held = setTimeout(() => {
    // Told it never came, the player isn't then taken off to it.
    window.stop()
    document.body.inert = false
    stillHere()
  }, HELD_MS)
  // Gone: overdue on a page Back restores, it would stop the reload above.
  window.addEventListener('pagehide', () => clearTimeout(held), { once: true })
  if (replace) window.location.replace(to)
  else window.location.assign(to)
}
