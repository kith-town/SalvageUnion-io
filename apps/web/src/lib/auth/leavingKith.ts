import { kithSignOutHref } from 'kithtown/kith/core'
import { inActivityFrame } from 'kithtown/worker/activity/browser'
import { KITH, SITE_HOST } from './paths'

/** How long signing out waits to hear that Kith.town is there. */
const KITH_ANSWERS_MS = 4_000
/** And, once it has set off, how long before the page is the player's again. */
const KITH_LOADS_MS = 10_000

/** Holds the page still, but for its toasts, which say why. Answers what lets it go. */
function holdPage(): () => void {
  const held = [...document.body.children].filter(
    (part): part is HTMLElement =>
      part instanceof HTMLElement && part.localName !== 'st-toaster' && !part.inert
  )
  for (const part of held) part.inert = true
  return () => {
    for (const part of held) part.inert = false
  }
}

/**
 * For signing out: the way to end the session Kith.town's sign-in left in this
 * browser too, which would sign the next person straight back in. Asked as Sign
 * out is pressed, so the wait to hear whether Kith.town answers (going there
 * while it doesn't would strand the browser) is over by the time it is needed.
 *
 * What it answers, called once signed out here, goes to Kith.town and back to
 * `to`, a path on this site (`left`), or says `away`. `settingOff` is called
 * as the page is told to go, Kith.town having answered. With `replace`, the page
 * left isn't one Back returns to. Null where there is
 * nothing to end: a local build, or the Discord Activity's frame.
 */
export function leavingKith():
  | ((to: string, how?: { replace: boolean; settingOff?: () => void }) => Promise<'left' | 'away'>)
  | null {
  const { hostname } = window.location
  if (hostname !== SITE_HOST || inActivityFrame(hostname)) return null
  // Whether it is well, not only there: its page would leave the player on an error of its own.
  const ask = () =>
    fetch(new URL('/healthz', kithSignOutHref(KITH.self)), {
      cache: 'no-store',
      signal: AbortSignal.timeout(KITH_ANSWERS_MS)
    }).then(
      answer => answer.ok,
      () => false
    )
  const asked = Date.now()
  const first = ask()
  // Asked again if that was a no, or is old by now: signing out may have waited on a question.
  const answers = async () =>
    (Date.now() - asked < 2 * KITH_ANSWERS_MS && (await first)) || (await ask())
  return async (to, { replace, settingOff } = { replace: false }) => {
    // Nothing is started on a page about to go.
    const letGo = holdPage()
    try {
      if (!(await answers())) return 'away'
      const href = kithSignOutHref(KITH.self, to)
      settingOff?.()
      if (replace) window.location.replace(href)
      else window.location.assign(href)
      const went = await new Promise<boolean>(resolve => {
        // Still here: stopped on the way, or Kith.town never came.
        const timer = setTimeout(resolve, KITH_LOADS_MS, false)
        const gone = () => {
          clearTimeout(timer)
          resolve(true)
        }
        window.addEventListener('pagehide', gone, { once: true })
      })
      // Told it never came, the player isn't then taken off to it.
      if (!went) window.stop()
      return went ? 'left' : 'away'
    } finally {
      letGo()
    }
  }
}
