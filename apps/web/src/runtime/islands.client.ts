/**
 * islands.client — the one script every page loads, beside the islands.
 *
 * Astro mounts the islands (`astro/components/Islands.astro`). This script
 * does the page's work around them: error reporting and chunk recovery, the
 * signed-in mark the account islands and Sign in read, the static chips'
 * fit, Cmd+K before a search has mounted, the wiki links, sharing, the guide
 * contents, the service worker and the offline warm. It loads no React.
 */

import { survivesTranslation } from 'kithtown/ui/translated'
import { watchStaticChipFill, watchStaticTokenOverflow } from '../components/entity/staticRuntime'
import { widthAtLeast } from '../design/breakpoint'
import { readAccountHint, readLastGame } from '../lib/accountHint'
import { browserStorage, markLastGame, markSignedIn } from '../lib/accountState'
import { appPath } from '../lib/appBase'
import { watchCreateAccount } from '../lib/auth/signUpHref'
import { storedSessionAccount } from '../lib/auth/storedSession'
import { initBrowserObservability, installChunkRecovery } from '../lib/observability'
import { keepSearchPlace } from '../lib/searchPlace'
import { openSearchSheet } from '../lib/searchSheet'
import { correctShortcutHints, isSearchShortcut } from '../lib/searchShortcut'
import { watchSharePage } from '../lib/sharePage'
import { registerSiteWorker } from '../lib/sw/siteWorker'
import { installTrustedTypesPolicy } from '../lib/trustedTypes'
import { countWaiting } from '../lib/waitingCount'
import { focusMarkedContent } from './focusMarked'
import { isInstalledApp } from './installedApp'
import { watchInstall } from './installPrompt'
import { ISLAND_COMMIT } from './islandCommit'
import { watchListingCrumb } from './listingCrumb'
import { PAGE_CONTENTS_MENU_ID } from './pageContentsMenuId'
import { trackScrollbarWidth } from './scrollbarWidth'
import { themeKit } from './themeKit'
import { whenShown } from './whenShown'

// A page opened from search: the next Tab starts in its content, the page at its top (r8 G3).
focusMarkedContent()
// The list link above a title keeps the filters the reader came with.
watchListingCrumb()
// Browser error reporting to the Worker (production builds), from the single client entry.
trackScrollbarWidth()
initBrowserObservability()

// An island's chunk is the first import to fail on a page older than the
// deploy. See `installChunkRecovery` in lib/observability.ts.
installChunkRecovery()

// A browser's translator swaps every text for its own, and React would crash on the next change.
survivesTranslation()

// The served header's Create account comes back to the page it is pressed on.
watchCreateAccount()

// The Trusted Types default policy, before anything registers the service worker.
installTrustedTypesPolicy()

// Sign in hides while somebody is signed in (`lib/accountBar.ts`); the
// account islands read the same hint (`directives/signedIn.ts`).
markSignedIn(document, readAccountHint(browserStorage()) !== null)
void countWaiting(
  document,
  readAccountHint(browserStorage()) === null ? null : storedSessionAccount(browserStorage())
)
// The home's welcome-back strip names the Game last opened, where the device remembers one.
markLastGame(document, readLastGame(browserStorage()), gameId =>
  appPath(`/campaigns/${encodeURIComponent(gameId)}`)
)

/** Something the last page had no time to say as a player signed out (`signOutNotice.ts`'s key). */
function signOutNoticeOwed(): boolean {
  try {
    return sessionStorage.getItem('su:sign-out-notice') !== null
  } catch {
    // No storage: nothing was marked.
    return false
  }
}

// A sign-in that did not finish and came back to this page, or a sign-out with something
// still to say: its one notice, in a toaster drawn for it (`signInNoticeDoor.ts`, a chunk only
// that page loads). The marks are `SIGN_IN_FAILED` and `SIGN_IN_AWAY` (lib/auth/signInMark.ts) and
// `signOutNotice.ts`'s, spelled out so no module rides every page for them.
const drawNotice = () =>
  void import('./signInNoticeDoor').then(m => m.drawSignInNotice()).catch(() => undefined)
if (
  document.cookie.includes('su_sign_in=failed') ||
  document.cookie.includes('su_sign_in=away') ||
  signOutNoticeOwed()
)
  drawNotice()
// Back may bring this page as it was, without running it again.
window.addEventListener('pageshow', event => {
  if (event.persisted && signOutNoticeOwed()) drawNotice()
})

// A contentful Mini's chips that do not fit beside its name go to its body's first row (C2b); an island's fit from `Mini`.
watchStaticTokenOverflow()
// A head's chips fill from its bottom-right corner (§4.7); an island's fit from `Head`, `CompactIndex`, `ChapterBand`.
watchStaticChipFill()

/** Set once a search field has mounted; its own listener then answers Cmd+K. */
let searchMounted = false
document.addEventListener(ISLAND_COMMIT, event => {
  if ((event.target as HTMLElement).dataset.island === 'SearchIsland') searchMounted = true
})

/**
 * Opens search: the page's field (the first one drawn), else the narrow bar's
 * sheet; false where it has neither.
 */
function focusSearch(): boolean {
  for (const input of document.querySelectorAll<HTMLInputElement>(
    '[data-island="SearchIsland"] input'
  )) {
    if (input.getClientRects().length === 0) continue
    keepSearchPlace(input)
    input.focus()
    input.select()
    return true
  }
  return openSearchSheet()
}

/**
 * Cmd+K / Ctrl+K, or "/", before any search field has mounted: focus the
 * server-rendered field on show, which wakes its island (`interaction`), and
 * the island's mount keeps the focus. After that `SearchIsland` answers the
 * shortcut itself.
 */
function onSearchShortcut(event: KeyboardEvent): void {
  if (searchMounted || !isSearchShortcut(event)) return
  if (focusSearch()) event.preventDefault()
}

document.addEventListener('keydown', onSearchShortcut)
// A link that opens search where the page has one (the home's "Look something
// up"): with none, or without this script, it goes where it points.
document.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('[data-search-open]') : null
  if (!link || event.defaultPrevented) return
  if (event instanceof MouseEvent && (event.metaKey || event.ctrlKey || event.shiftKey)) return
  if (focusSearch()) event.preventDefault()
})
// The header's light and dark button: its place is held until the element draws.
void themeKit()
// The served key caps say "⌘K"; off a Mac they say "Ctrl K" from the start.
correctShortcutHints(document, navigator.platform)
watchSharePage(document)
// A long page's floating "On this page": search and its sections in reach, on
// a phone. Its script loads only at a phone's width, where the button draws,
// or on a Page whose sections are the band's menu, which floats it on a
// desktop too (`PageContentsMenu`).
const phone = matchMedia(`not ${widthAtLeast('sm')}`)
const contentsMenu = document.getElementById(PAGE_CONTENTS_MENU_ID)
function startPageJump(): void {
  if (!phone.matches && !contentsMenu) return
  phone.removeEventListener('change', startPageJump)
  void import('./pageJump').then(({ watchPageJump }) => watchPageJump(document))
}
phone.addEventListener('change', startPageJump)
startPageJump()
// A section followed from the band's menu closes it.
contentsMenu?.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('a[href^="#"]')) {
    contentsMenu.hidePopover?.()
  }
})

// A guide page served as static HTML: its contents mark the section in view.
// Plain DOM in its own chunk, fetched only on such a page; a guide card that
// is an island starts the same watcher itself (`GuideSteps`).
const guidePages = document.querySelectorAll('.su-guide--page')
if (guidePages.length > 0) {
  void import('../components/referenceEntity/card/guideContents')
    .then(m => {
      for (const root of guidePages) m.watchGuideContents(root)
    })
    .catch((error: unknown) => {
      console.warn('[guide] could not watch the contents', error)
    })
}

// The site's one service worker, which keeps visited pages readable offline.
whenShown(registerSiteWorker)
// The foot's "Install app": drawn once the browser offers an install (its chunk loads then).
watchInstall()

/**
 * Fill the offline page cache — but only for an installed app, and only once
 * the page the reader actually asked for has been dealt with.
 *
 * Hung off `load` rather than `DOMContentLoaded`, so a background warm of every page can never compete with first paint or with
 * the interactive parts of the page. In a browser tab it costs a `matchMedia`
 * check and nothing more: the warm's chunk loads only in an installed app.
 */
function startOfflineWarm(): void {
  if (!isInstalledApp()) return
  void import('./offlineWarm.client')
    .then(m => m.warmOfflineCacheIfInstalled())
    .catch((error: unknown) => {
      // Offline caching is a progressive enhancement; the site reads fine
      // without it, so a failure here is logged and nothing else.
      console.warn('[offline] could not warm the page cache', error)
    })
}

whenShown(() => {
  if (document.readyState === 'complete') {
    startOfflineWarm()
  } else {
    window.addEventListener('load', startOfflineWarm, { once: true })
  }
})
