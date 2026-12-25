/**
 * The two doors the SRD's Union bar opens into the app (`/sign-in`,
 * `/sign-out?to=…`): each acts once the session is known, and once only.
 */

import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { act, render, screen, waitFor } from '@testing-library/react'
import { installServerMocks } from '../../../components/__tests__/serverMock'
import { toast } from '../../../components/containers/toast'
import { ACCOUNT_HINT_KEY } from '../../../lib/accountHint'
import type { SyncState } from '../../../replica/syncContext'
import { markSignOutNotice, owedSignOutNotice } from '../../../runtime/signOutNotice'

let signedOut = 0
let noted = 0
let canNote = true
let refusal: Error | null = null
const serverMocks = await installServerMocks({
  router: 'probed',
  authReact: {
    signOut: async () => {
      if (refusal !== null) throw refusal
      signedOut++
    },
    noteSignOut: async () => {
      noted++
      return canNote
    }
  }
})
afterAll(() => serverMocks.restore())

const { SignInHandoff, SignOutHandoff } = await import('../AccountHandoff')
const { SyncContext } = await import('../../../replica/syncContext')

const sync = (status: SyncState['status']): SyncState => ({
  status,
  canWrite: status === 'live',
  outdated: false
})

let replaced: string[] = []
let replaceSpy: ReturnType<typeof spyOn> | null = null

beforeEach(() => {
  refusal = null
  signedOut = 0
  noted = 0
  canNote = true
  replaced = []
  window.location.href = 'http://localhost/npcs/raider/'
  serverMocks.navigations.length = 0
  serverMocks.signIns.length = 0
  replaceSpy = spyOn(window.location, 'replace').mockImplementation((to: string | URL) => {
    replaced.push(String(to))
  })
})
afterEach(() => {
  // A sign-out's page left, as going off to the next one does.
  window.dispatchEvent(new Event('pagehide'))
  document.body.inert = false
  replaceSpy?.mockRestore()
  window.location.href = 'http://localhost/'
})

describe('/sign-in', () => {
  test('waits while the session loads, then starts Discord’s round trip once', async () => {
    const view = render(
      <SyncContext.Provider value={sync('syncing')}>
        <SignInHandoff />
      </SyncContext.Provider>
    )
    expect(screen.getByText('Signing in…')).toBeTruthy()
    expect(serverMocks.signIns).toEqual([])

    await act(async () => {
      view.rerender(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignInHandoff />
        </SyncContext.Provider>
      )
    })
    expect(serverMocks.signIns).toHaveLength(1)

    // A later status change does not start it again.
    await act(async () => {
      view.rerender(
        <SyncContext.Provider value={sync('live')}>
          <SignInHandoff />
        </SyncContext.Provider>
      )
    })
    expect(serverMocks.signIns).toHaveLength(1)
    expect(serverMocks.navigations).toEqual([])
  })

  test('a player already signed in goes straight to the Builder', async () => {
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('live')}>
          <SignInHandoff />
        </SyncContext.Provider>
      )
    })
    expect(serverMocks.signIns).toEqual([])
    expect(serverMocks.navigations).toEqual([{ to: '/', replace: true }])
  })
})

describe('/sign-out', () => {
  test('does not sign out before the session has loaded', async () => {
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('syncing')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    expect(screen.getByText('Signing out…')).toBeTruthy()
    expect(signedOut).toBe(0)
    expect(replaced).toEqual([])
  })

  test('ends the session, then returns to the page the menu was opened on', async () => {
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('live')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    // The kit's sign-out loads on the press, so it is waited for.
    await waitFor(() => expect(replaced).toEqual(['http://localhost/chassis/mule/']))
    expect(signedOut).toBe(1)
  })

  test('a session that already lapsed: the press is noted, for the next Sign in to ask who, then back', async () => {
    localStorage.setItem(ACCOUNT_HINT_KEY, '{}')
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    expect(signedOut).toBe(0)
    expect(noted).toBe(1)
    expect(localStorage.getItem(ACCOUNT_HINT_KEY)).toBeNull()
    expect(replaced).toEqual(['http://localhost/chassis/mule/'])
  })

  test('a lapsed session’s sign-out that did not go through says so', async () => {
    canNote = false
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    await waitFor(() => expect(serverMocks.navigations).toEqual([{ to: '/', replace: true }]))
    expect(replaced).toEqual([])
    expect(toast.getToasts().map(line => line.title)).toEqual([
      expect.stringMatching(/The next person to press Sign in here could open your account\./)
    ])
    toast.dismiss()
    sessionStorage.clear()
  })

  test('reloaded on the way, it goes on telling of a copy still in this browser', async () => {
    canNote = false
    markSignOutNotice('signedOutCopyLeft')
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    await waitFor(() => expect(serverMocks.navigations).toHaveLength(1))
    expect(toast.getToasts().map(line => line.title)).toEqual([
      expect.stringMatching(/your work is still in this browser/)
    ])
    toast.dismiss()
    sessionStorage.clear()
  })

  test.each([
    ['signOutNotNoted', undefined],
    ['signedOutCopyLeft', 'signedOutCopyLeft']
  ] as const)('noted this time, what is still owed of %s goes on: %s', async (marked, owed) => {
    markSignOutNotice(marked)
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    await waitFor(() => expect(replaced).toHaveLength(1))
    expect(owedSignOutNotice()).toBe(owed)
    sessionStorage.clear()
  })

  test('Kith.town is neither asked nor visited: it stays signed in', async () => {
    window.location.href = 'https://salvageunion.io/build/sign-out'
    const asked = spyOn(globalThis, 'fetch').mockImplementation(
      (async () => new Response()) as unknown as typeof fetch
    )
    try {
      await act(async () => {
        render(
          <SyncContext.Provider value={sync('live')}>
            <SignOutHandoff to="/chassis/mule/" />
          </SyncContext.Provider>
        )
      })
      await waitFor(() => expect(replaced).toEqual(['https://salvageunion.io/chassis/mule/']))
      expect(signedOut).toBe(1)
      expect(asked.mock.calls.filter(([to]) => String(to).includes('kith.town'))).toEqual([])
    } finally {
      asked.mockRestore()
    }
  })

  test('a sign-out that fails stays in the app, where the toast says so', async () => {
    refusal = new Error('sign-out answered 500')
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('live')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    await waitFor(() => expect(serverMocks.navigations).toEqual([{ to: '/', replace: true }]))
    expect(replaced).toEqual([])
  })

  test('an address on somebody else’s site is not followed: home instead', async () => {
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('live')}>
          <SignOutHandoff to="https://elsewhere.example/steal" />
        </SyncContext.Provider>
      )
    })
    await waitFor(() => expect(replaced).toEqual(['http://localhost/']))
  })
})
