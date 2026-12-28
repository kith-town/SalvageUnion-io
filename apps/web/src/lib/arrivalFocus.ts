/**
 * Arriving on a page of the app (WCAG 2.4.3, 4.1.3): a client-side navigation
 * to a new path says the new page's title in a polite live region and moves
 * focus to its heading (`announceArrivals`, wired on the router in
 * `main.tsx`), as a full page load would put a screen reader at the top. A
 * change of the query or the hash alone moves nothing; focus the new page
 * already placed (a name selected for typing) is left where it is.
 *
 * Focus lands on what you made (r6 F7, WCAG 2.4.3): after a create that opens
 * its page (Create Pilot, Create Mech, a Blank create), the
 * new page's heading takes focus, so a keyboard user carries on from it
 * rather than from Skip to content. A Build With This or a Make a copy opens
 * with the new name selected for typing instead (`nameOnArrival.model.ts`).
 *
 * Called as the create navigates: it waits, a frame at a time, for the
 * address to leave the page it was called on and for that page's `<main>` to
 * hold its h1, then focuses it without scrolling. It gives up after
 * `MAX_FRAMES`.
 */

/** About two seconds at 60 frames a second: a sheet that takes longer has been left alone. */
const MAX_FRAMES = 120

type ArrivalDeps = {
  /** The next frame (`requestAnimationFrame`); a test passes its own. */
  schedule?: (run: () => void) => void
  /** The address's path (`location.pathname`); a test passes its own. */
  path?: () => string
}

/** The new page's heading: the first h1 in its `<main>` that is not a wizard step's. */
function arrivedHeading(): HTMLElement | null {
  for (const main of document.getElementsByTagName('main')) {
    for (const h1 of main.getElementsByTagName('h1')) {
      if (h1.closest('.su-wiz-shell') === null) return h1
    }
  }
  return null
}

export function focusHeadingOnArrival({ schedule, path }: ArrivalDeps = {}): void {
  if (typeof window === 'undefined') return
  const next = schedule ?? ((run: () => void) => window.requestAnimationFrame(run))
  const at = path ?? (() => window.location.pathname)
  const from = at()
  let frames = 0
  const tick = () => {
    frames += 1
    if (frames > MAX_FRAMES) return
    const heading = at() === from ? null : arrivedHeading()
    if (heading === null) {
      next(tick)
      return
    }
    focusHeading(heading)
  }
  next(tick)
}

function focusHeading(heading: HTMLElement): void {
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
  heading.focus({ preventScroll: true })
}

/** Whether the page on show was reached from another page of the app, not opened by the browser. */
let cameFromAPage = false
export const arrivedInApp = (): boolean => cameFromAPage

/** Focus the new page placed on purpose (a name selected for typing, a dialog): left there. */
function focusPlaced(doc: Document): boolean {
  const active = doc.activeElement
  if (active === null || active === doc.body || active.tagName === 'H1') return false
  return active.closest('main') !== null || active.closest('[role$=dialog]') !== null
}

/** The router's navigation events, as much of them as an arrival reads. */
type Navigations = {
  subscribe(
    event: 'onBeforeNavigate' | 'onResolved',
    listener: (event: {
      fromLocation?: { pathname: string }
      toLocation: { pathname: string }
      pathChanged: boolean
    }) => void
  ): () => void
}

/** A path without its last slash: the router drops it from the address a page was opened at. */
export const unslashed = (path: string) => path.replace(/\/$/, '')

/** The one polite region an arrival is said in, made on first use. */
function liveRegion(doc: Document): HTMLElement {
  const held = doc.getElementById('su-route-announcer')
  if (held !== null) return held
  const region = doc.createElement('div')
  region.id = 'su-route-announcer'
  region.className = 'su-sr-only'
  region.setAttribute('role', 'status')
  region.setAttribute('aria-live', 'polite')
  doc.body.append(region)
  return region
}

/**
 * Say each new page of a client-side navigation and put focus on its heading.
 * It waits, a frame at a time, for a heading that is not the one being left
 * (a new element, or new words in the same one), up to `MAX_FRAMES`, then says
 * the document's title. Answers the unsubscribe.
 */
export function announceArrivals(
  router: Navigations,
  { schedule, doc = document }: Pick<ArrivalDeps, 'schedule'> & { doc?: Document } = {}
): () => void {
  const next = schedule ?? ((run: () => void) => window.requestAnimationFrame(run))
  let leaving: { heading: HTMLElement | null; words: string } = { heading: null, words: '' }
  let arrival = 0
  const stopBefore = router.subscribe('onBeforeNavigate', event => {
    if (event.fromLocation !== undefined && event.pathChanged) cameFromAPage = true
    const heading = arrivedHeading()
    leaving = { heading, words: heading?.textContent ?? '' }
  })
  const stopResolved = router.subscribe('onResolved', event => {
    // The first load is the browser's own, and a query or hash change stays on the page.
    const { fromLocation, toLocation, pathChanged } = event
    if (fromLocation === undefined || !pathChanged) return
    if (unslashed(fromLocation.pathname) === unslashed(toLocation.pathname)) return
    arrival += 1
    const mine = arrival
    let frames = 0
    const tick = () => {
      if (mine !== arrival) return
      frames += 1
      const heading = arrivedHeading()
      const fresh =
        heading !== null && (heading !== leaving.heading || heading.textContent !== leaving.words)
      if (!fresh && frames <= MAX_FRAMES) {
        next(tick)
        return
      }
      const region = liveRegion(doc)
      region.textContent = doc.title
      if (heading !== null && !focusPlaced(doc)) focusHeading(heading)
    }
    next(tick)
  })
  return () => {
    stopBefore()
    stopResolved()
  }
}
