/**
 * The header's count of what waits on whoever is signed in: the kit's
 * `<st-waiting>`, served empty in every page's Union bar (`AppBar`). The
 * reference's client entry and the app each say who is here; its code loads
 * only with somebody signed in.
 */

import type { StWaiting } from 'kithtown/kith/ui/waiting'
import { WAITING_PATH } from '../rooms/routes'
import { GM_EDITS_SEEN_KEY } from './gmEditsSeen'

/** Counts for `account`, the id the stored session holds; `null` once nobody is signed in. */
export async function countWaiting(doc: Document, account: string | null): Promise<void> {
  const element = doc.querySelector<StWaiting>('st-waiting')
  if (!element || element.getAttribute('account') === (account ?? '')) return
  element.setAttribute('src', WAITING_PATH)
  element.setAttribute('account', account ?? '')
  if (account === null) {
    // What it kept of the last person here: its own code, which drops it, isn't loaded.
    try {
      sessionStorage.removeItem('st-waiting')
    } catch {
      // No storage, so nothing kept.
    }
    return
  }
  try {
    const [{ unseenGmEdits }] = await Promise.all([
      import('kithtown/saving/browser'),
      import('kithtown/kith/ui/waiting')
    ])
    element.unseen = ({ id, at }) => unseenGmEdits(GM_EDITS_SEEN_KEY, id, [{ ts: at }]).length > 0
  } catch {
    // A chunk that doesn't load: no count on this page.
  }
}
