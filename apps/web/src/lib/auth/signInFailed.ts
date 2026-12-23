/**
 * The page's half of a sign-in that did not finish (`signInMark.ts`): it reads
 * the mark as it loads and, only then, loads its one notice
 * (`runtime/signInNotice.ts`), which takes the mark away, so a reload says
 * nothing.
 */

import { SIGN_IN_AWAY, SIGN_IN_FAILED } from './signInMark'

type Cookies = Pick<Document, 'cookie'>

/** Whether a failed sign-in's mark is on this page, and which: `away` where Kith.town was. */
export function signInFailed(doc: Cookies = document): 'failed' | 'away' | null {
  const marks = doc.cookie.split('; ')
  if (marks.includes(SIGN_IN_AWAY)) return 'away'
  return marks.includes(SIGN_IN_FAILED) ? 'failed' : null
}

/** Reads the mark and takes it away: said once for each failed sign-in. */
export function takeSignInFailed(doc: Cookies = document): 'failed' | 'away' | null {
  const why = signInFailed(doc)
  if (why !== null) doc.cookie = `${SIGN_IN_FAILED.split('=')[0]}=; Path=/; Max-Age=0`
  return why
}
