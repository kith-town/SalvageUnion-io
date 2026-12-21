/**
 * signInNotice — the app's one notice of a sign-in that did not finish
 * (`lib/auth/signInFailed.ts`), in the document's one toaster (`toast.ts`).
 *
 * The app's entry imports it outright: a chunk of its own would split the
 * catalogue and the toaster out of the chunks every route already loads.
 */

import { toast } from '../components/containers/toast'
import { takeSignInFailed } from '../lib/auth/signInFailed'
import { containersCopy } from '../messages/components-containers'

/** How long the notice stays: it arrives with the page, not under a press. */
const SIGN_IN_NOTICE_MS = 8000

/**
 * Says the notice once, where the page carries the mark, and takes the mark
 * away. A toaster it has to make waits to settle first (`toast.ts`), so the
 * notice is read out.
 */
export function saySignInNotice(doc: Document = document): void {
  if (!takeSignInFailed(doc)) return
  // A failed act is `toast.error` (K8).
  toast.error(containersCopy('signInDidNotFinish'), {
    id: 'sign-in-failed',
    duration: SIGN_IN_NOTICE_MS
  })
}
