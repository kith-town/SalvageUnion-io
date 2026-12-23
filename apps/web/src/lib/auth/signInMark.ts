/**
 * The mark a sign-in that did not finish leaves for the page it comes back to:
 * a cookie the Worker's `callback` sets and the page reads once and takes away
 * (`signInFailed.ts`). It says only that it failed, never why, and is never in
 * the address, so no reload or shared link repeats it.
 *
 * Its own module, with no imports: the Worker and the page both name it.
 */
export const SIGN_IN_FAILED = 'su_sign_in=failed'

/** As `SIGN_IN_FAILED`, for one not started since Kith.town isn't answering (`awayMark`). */
export const SIGN_IN_AWAY = 'su_sign_in=away'
