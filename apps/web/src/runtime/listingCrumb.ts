/**
 * The list link above a title, followed by a reader who came from that list:
 * it goes back to the list as they left it, its filters and sort with it, as
 * the browser's Back does. A list keeps them in its address
 * (`lib/useListingFilters`), so the page before this one says them, and each page
 * notes its address as it is left (`PAGE_LEFT`): a page fetched ahead, while
 * the reader still filtered, was told the address of that moment.
 */
export function listingAddress(
  link: string,
  from: string,
  ...notes: (string | null)[]
): string | null {
  if (!URL.canParse(link) || !URL.canParse(from)) return null
  const list = new URL(link)
  const isTheList = (url: URL) => url.origin === list.origin && url.pathname === list.pathname
  if (!isTheList(new URL(from))) return null
  // The newest note that names the list, else what this page was told.
  const said = [...notes, from].flatMap(at =>
    at !== null && URL.canParse(at) ? [new URL(at)] : []
  )
  const search = said.find(isTheList)?.search ?? ''
  return search === '' ? null : list.origin + list.pathname + search
}

/** Where the address of the page last left is kept, for this tab. */
const PAGE_LEFT = 'su-page-left'

function pageLeft(): string | null {
  try {
    return window.sessionStorage.getItem(PAGE_LEFT)
  } catch {
    return null
  }
}

const pathOf = (at: string) => (URL.canParse(at) ? new URL(at).pathname : at)

/**
 * The page before this one, kept with this one's place in the history: a later
 * page takes the note over. A note of the same page is newer (its filters
 * changed since, and the browser's Forward came back here).
 */
function cameFrom(): string | null {
  const state: unknown = window.history.state
  const kept = state !== null && typeof state === 'object' && PAGE_LEFT in state && state[PAGE_LEFT]
  const left = pageLeft()
  if (typeof kept !== 'string') return left
  return left !== null && pathOf(left) === pathOf(kept) ? left : kept
}

function noteLeft(): void {
  try {
    const from = cameFrom()
    if (from !== null)
      window.history.replaceState({ ...window.history.state, [PAGE_LEFT]: from }, '')
    window.sessionStorage.setItem(PAGE_LEFT, window.location.href)
  } catch {
    // Storage is blocked or full: the page before this one still says it.
  }
}

/** Sets the link as it is pressed, so a new tab opens the same list. */
export function watchListingCrumb(doc: Document = document): void {
  const links = new WeakMap<HTMLAnchorElement, string>()
  const keep = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest('.su-crumbs__link') : null
    if (!(link instanceof HTMLAnchorElement)) return
    // From the address it was served with: the browser's Back can bring this page, and its link, back.
    const served = links.get(link) ?? link.href
    links.set(link, served)
    link.href = listingAddress(served, doc.referrer, pageLeft(), cameFrom()) ?? served
  }
  doc.addEventListener('click', keep, true)
  doc.addEventListener('auxclick', keep, true)
  window.addEventListener('pagehide', noteLeft)
}
