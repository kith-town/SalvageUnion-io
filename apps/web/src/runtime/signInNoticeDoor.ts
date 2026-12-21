/**
 * signInNoticeDoor — the way in to a reference page's sign-in notice
 * (`signInNoticeDrawn.ts`). The page script imports only this, which imports
 * nothing outright: the notice's own preload list (React, the toaster) then
 * rides in this chunk, not in the script every page loads.
 */

export const drawSignInNotice = () => import('./signInNoticeDrawn').then(m => m.drawSignInNotice())
