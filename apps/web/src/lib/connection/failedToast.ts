/**
 * A failed act's toast (K8: `toast.error`), with Try again where trying again
 * could land: a lost connection or a defect. A room's refusal is a decision
 * and a signed-out or outdated tab cannot write at all, so those say why
 * alone.
 */

import { toast } from '../../components/index'
import { sharedCopy } from '../../messages/components-shared'
import { RoomDeclined } from '../../replica/roomSocket'
import { StaleWriteRefused, WritesBlockedOffline } from '../../replica/sync'
import { failureMessage } from './useServerAction'

/** Whether pressing again could land what `err` stopped. */
export function mayTryAgain(err: unknown): boolean {
  if (err instanceof RoomDeclined || err instanceof StaleWriteRefused) return false
  if (err instanceof WritesBlockedOffline)
    return ['offline', 'settling', 'unanswered'].includes(err.reason)
  return true
}

/** Say the act failed (`failureMessage`), offering `again` where it could land. */
export function failedToast(err: unknown, fallback: string, again: () => void): void {
  const message = failureMessage(err, fallback)
  toast.error(
    message,
    mayTryAgain(err) ? { action: { label: sharedCopy('tryAgain'), onClick: again } } : undefined
  )
}
