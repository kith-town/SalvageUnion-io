/**
 * A failed act's toast offers Try again only where pressing again could land
 * (K8: "Try again", never "Retry").
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { toast } from '../../../components/index'
import { RoomDeclined } from '../../../replica/roomSocket'
import { WritesBlockedOffline } from '../../../replica/sync'
import { failedToast, mayTryAgain } from '../failedToast'

afterEach(() => toast.dismiss())

describe('failedToast', () => {
  test('a lost connection or a defect offers Try again, which runs the act again', () => {
    let again = 0
    failedToast(new WritesBlockedOffline('offline'), 'Not deleted.', () => again++)
    const line = toast.getToasts().at(-1) as {
      action?: { label: string; onClick: (e: never) => void }
    }
    expect(line.action?.label).toBe('Try again')
    line.action?.onClick(undefined as never)
    expect(again).toBe(1)
    expect(mayTryAgain(new WritesBlockedOffline('unanswered'))).toBe(true)
  })

  test('a refusal, or a tab that cannot write at all, says why alone', () => {
    expect(mayTryAgain(new RoomDeclined('Not yours'))).toBe(false)
    expect(mayTryAgain(new WritesBlockedOffline('signedOut'))).toBe(false)
    expect(mayTryAgain(new WritesBlockedOffline('outdated'))).toBe(false)
    expect(mayTryAgain(new Error('boom'))).toBe(true)
  })
})
