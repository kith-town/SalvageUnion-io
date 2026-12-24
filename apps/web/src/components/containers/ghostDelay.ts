/** How long a wait lasts before its ghosts show, as the kit has it: a quick page never flashes them. */
const LATE_MS = 500

/** When the wait on the page began: the first one with the page itself. */
let began = 0

/**
 * What is left of that for ghosts drawn now. One wait takes over from another
 * (the shell's, a route's, a page's `Together`), so ghosts drawn while others
 * stand go on from those: below 0 once they show, and they never blink.
 */
export function ghostDelay(): string {
  if (typeof document === 'undefined') return `${LATE_MS}ms`
  const now = performance.now()
  if (!document.querySelector('[data-ghosts]')) began = now
  return `${Math.round(LATE_MS - (now - began))}ms`
}
