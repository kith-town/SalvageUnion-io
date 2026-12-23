/**
 * signInNoticeDoor — the way in to a reference page's sign-in notice
 * (`signInNoticeDrawn.ts`). The page script imports only this, which imports
 * nothing outright: the notice's own preload list (React, the toaster) then
 * rides in this chunk, not in the script every page loads.
 */

/** `restored`: Back brought the page as it was (`signOutNotice.ts`). */
export const drawSignInNotice = (restored = false) =>
  import('./signInNoticeDrawn').then(m => m.drawSignInNotice(document, restored))
