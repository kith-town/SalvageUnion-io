/**
 * signInNoticeDrawn — a reference page's notice of a sign-in that did not
 * finish, or of a sign-out Kith.town didn't hear (`signOutNotice.ts`). Such a page has a toaster only where an island toasts, so this
 * mounts a `ToasterMount` for the notice. A chunk only a page carrying the mark loads.
 */

import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { ToasterMount } from '../components/containers/Toaster'
import { saySignInNotice } from './signInNotice'
import { saySignOutNoticeAgain } from './signOutNotice'

/** Mounts a toaster (its region) and says the notice owed; the answer unmounts it (a test's use). */
export function drawSignInNotice(doc: Document = document, restored = false): () => void {
  // The toast region is fixed, so its host's place in the page does not show.
  const host = doc.body.appendChild(doc.createElement('div'))
  const root = createRoot(host)
  root.render(createElement(ToasterMount))
  saySignInNotice(doc)
  saySignOutNoticeAgain(restored)
  return () => {
    root.unmount()
    host.remove()
  }
}
