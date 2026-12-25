import { afterAll, afterEach, describe, expect, spyOn, test } from 'bun:test'
import { waitFor } from '@testing-library/react'
import { toast } from '../../components/containers/toast'

let someone = false
const session = await import('../../lib/auth/session')
const asked = spyOn(session, 'signedIn').mockImplementation(async () => someone)
afterAll(() => asked.mockRestore())

const { saySignOutNotice, saySignOutNoticeAgain } = await import('../signOutNotice')

const MARK = 'su:sign-out-notice'
const COPY_LEFT = /your work is still in this browser/
const showing = () => toast.getToasts().map(line => line.title)

afterEach(async () => {
  toast.dismiss()
  sessionStorage.clear()
  await waitFor(() => expect(showing()).toEqual([]))
})

describe('what a player who signed out must still read', () => {
  test('stays until closed, and is said again by a page that loads at once', async () => {
    saySignOutNotice('signedOutCopyLeft')
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(COPY_LEFT)]))
    expect(toast.getToasts()[0]).toMatchObject({
      duration: Number.POSITIVE_INFINITY,
      closeButton: true
    })
    // Other news doesn't take it away.
    toast.success('Exported')
    await waitFor(() => expect(showing()).toHaveLength(2))
    // The page went before it could be read: a new one has the mark, not the toast.
    const mark = sessionStorage.getItem(MARK) ?? ''
    toast.dismiss()
    await waitFor(() => expect(showing()).toEqual([]))
    // Closed here, it would not have been said again.
    expect(sessionStorage.getItem(MARK)).toBeNull()
    sessionStorage.setItem(MARK, mark)
    saySignOutNoticeAgain()
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(COPY_LEFT)]))
    // Still marked, so a page after this one has it too.
    expect(sessionStorage.getItem(MARK)).not.toBeNull()
  })

  test('each notice is said again in its own words', async () => {
    sessionStorage.setItem(MARK, `signOutNotNoted ${Date.now()}`)
    saySignOutNoticeAgain()
    await waitFor(() =>
      expect(showing()).toEqual([
        expect.stringMatching(/The next person to press Sign in here could open your account\./)
      ])
    )
  })

  test('is not said again unmarked, long after, or once signed in again', async () => {
    saySignOutNoticeAgain()
    sessionStorage.setItem(MARK, `something ${Date.now()}`)
    saySignOutNoticeAgain()
    sessionStorage.setItem(MARK, `signedOutCopyLeft ${Date.now() - 3_600_000}`)
    saySignOutNoticeAgain()
    expect(sessionStorage.getItem(MARK)).toBeNull()
    someone = true
    sessionStorage.setItem(MARK, `signedOutCopyLeft ${Date.now()}`)
    saySignOutNoticeAgain()
    await new Promise(done => setTimeout(done, 20))
    someone = false
    expect(showing()).toEqual([])
  })
})
