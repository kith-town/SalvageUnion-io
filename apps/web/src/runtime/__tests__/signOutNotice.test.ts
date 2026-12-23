import { afterAll, afterEach, describe, expect, spyOn, test } from 'bun:test'
import { waitFor } from '@testing-library/react'
import { toast } from '../../components/containers/toast'

let someone = false
const session = await import('../../lib/auth/session')
const asked = spyOn(session, 'signedIn').mockImplementation(async () => someone)
afterAll(() => asked.mockRestore())

const { markSignOutNotice, owedSignOutNotice, saySignOutNotice, saySignOutNoticeAgain } =
  await import('../signOutNotice')

const MARK = 'su:sign-out-notice'
const KITH_LEFT = /you may still be signed in there/
const showing = () => toast.getToasts().map(line => line.title)

afterEach(async () => {
  toast.dismiss()
  sessionStorage.clear()
  await waitFor(() => expect(showing()).toEqual([]))
})

describe('what a player who signed out must still read', () => {
  test('stays until closed, and is said again by a page that loads at once', async () => {
    saySignOutNotice('stillOnKith')
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(KITH_LEFT)]))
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
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(KITH_LEFT)]))
  })

  test('is not said again of anything else, long after, or once signed in again', async () => {
    sessionStorage.setItem(MARK, `signOut ${Date.now()}`)
    saySignOutNoticeAgain()
    sessionStorage.setItem(MARK, `stillOnKith ${Date.now() - 3_600_000}`)
    saySignOutNoticeAgain()
    someone = true
    sessionStorage.setItem(MARK, `stillOnKith ${Date.now()}`)
    saySignOutNoticeAgain()
    await new Promise(done => setTimeout(done, 20))
    someone = false
    expect(showing()).toEqual([])
  })

  test('is said by the page a reload brings, when it cut the trip to Kith.town short', async () => {
    const type = spyOn(performance, 'getEntriesByType')
    try {
      type.mockReturnValue([{ type: 'navigate' }] as unknown as PerformanceEntryList)
      markSignOutNotice('stillOnKith', true)
      saySignOutNoticeAgain()
      expect(sessionStorage.getItem(MARK)).toBeNull()
      await new Promise(done => setTimeout(done, 20))
      expect(showing()).toEqual([])
      type.mockReturnValue([{ type: 'reload' }] as unknown as PerformanceEntryList)
      markSignOutNotice('stillOnKith', true)
      saySignOutNoticeAgain()
      await waitFor(() => expect(showing()).toEqual([expect.stringMatching(KITH_LEFT)]))
    } finally {
      type.mockRestore()
    }
  })

  test('is said by a page Back brings as it was', async () => {
    markSignOutNotice('stillOnKith', true)
    saySignOutNoticeAgain(true)
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(KITH_LEFT)]))
  })

  test('is still owed until shown, so the next page has it too', async () => {
    markSignOutNotice('signedOutCopyLeft')
    saySignOutNoticeAgain()
    expect(owedSignOutNotice()).toBe('signedOutCopyLeft')
    await waitFor(() => expect(showing()).toHaveLength(1))
    expect(owedSignOutNotice()).toBe('signedOutCopyLeft')
    sessionStorage.setItem(MARK, `stillOnKith ${Date.now() - 3_600_000} off`)
    expect(owedSignOutNotice()).toBeUndefined()
  })

  test('says the browser’s copy is still here on arriving back from Kith.town', async () => {
    markSignOutNotice('signedOutCopyLeft')
    saySignOutNoticeAgain()
    await waitFor(() => expect(showing()).toEqual([expect.stringMatching(/could not be removed/)]))
  })
})
