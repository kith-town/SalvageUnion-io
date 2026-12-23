/**
 * The two doors the SRD's Union bar opens into the app (`/sign-in`,
 * `/sign-out?to=…`): each acts once the session is known, and once only.
 */

import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { act, render, screen, waitFor } from '@testing-library/react'
import { installServerMocks } from '../../../components/__tests__/serverMock'
import { ACCOUNT_HINT_KEY } from '../../../lib/accountHint'
import { markSignOutPress } from '../../../lib/auth/signOutPress'
import type { SyncState } from '../../../replica/syncContext'

let signedOut = 0
let refusal: Error | null = null
const serverMocks = await installServerMocks({
  router: 'probed',
  authReact: {
    signOut: async () => {
      if (refusal !== null) throw refusal
      signedOut++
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
  replaced = []
  window.location.href = 'http://localhost/npcs/raider/'
  serverMocks.navigations.length = 0
  serverMocks.signIns.length = 0
  replaceSpy = spyOn(window.location, 'replace').mockImplementation((to: string | URL) => {
    replaced.push(String(to))
  })
})
afterEach(() => {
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

  test('a player already signed in goes straight to the Training Bay', async () => {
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

  test('a session that already lapsed is not signed out again: straight back', async () => {
    localStorage.setItem(ACCOUNT_HINT_KEY, '{}')
    await act(async () => {
      render(
        <SyncContext.Provider value={sync('signedOut')}>
          <SignOutHandoff to="/chassis/mule/" />
        </SyncContext.Provider>
      )
    })
    expect(signedOut).toBe(0)
    expect(localStorage.getItem(ACCOUNT_HINT_KEY)).toBeNull()
    expect(replaced).toEqual(['http://localhost/chassis/mule/'])
  })

  test('a lapsed session still ends Kith.town’s, or says it could not', async () => {
    window.location.href = 'https://salvageunion.io/build/sign-out'
    const answers = spyOn(globalThis, 'fetch')
    markSignOutPress()
    const open = (status: SyncState['status'] = 'signedOut') =>
      act(async () => {
        render(
          <SyncContext.Provider value={sync(status)}>
            <SignOutHandoff to="/chassis/mule/" />
          </SyncContext.Provider>
        )
      })
    try {
      answers.mockImplementation((async () => new Response()) as unknown as typeof fetch)
      await open()
      await waitFor(() => expect(replaced).toHaveLength(1))
      expect(new URL(replaced[0] ?? '').origin).toBe('https://kith.town')
      expect(new URL(replaced[0] ?? '').searchParams.get('to')).toBe('/chassis/mule/')
      window.dispatchEvent(new Event('pagehide'))
      expect(serverMocks.navigations).toEqual([])

      answers.mockImplementation(
        (async () => new Response('', { status: 503 })) as unknown as typeof fetch
      )
      await open()
      await waitFor(() => expect(serverMocks.navigations).toEqual([{ to: '/', replace: true }]))
      expect(replaced).toHaveLength(1)

      // Signed in and pressed here: on to Kith.town once, and nowhere else.
      window.location.href = 'https://salvageunion.io/build/sign-out'
      replaced.length = 0
      markSignOutPress()
      answers.mockImplementation((async () => new Response()) as unknown as typeof fetch)
      await open('live')
      await waitFor(() => expect(replaced).toHaveLength(1))
      expect(new URL(replaced[0] ?? '').origin).toBe('https://kith.town')
      await act(async () => {
        window.dispatchEvent(new Event('pagehide'))
        await new Promise(done => setTimeout(done, 20))
      })
      expect(replaced).toHaveLength(1)

      // Another site's link: nobody pressed Sign out here.
      sessionStorage.clear()
      await open()
      expect(replaced[1]).toBe('https://salvageunion.io/chassis/mule/')
      await open('live')
      await waitFor(() => expect(replaced[2]).toBe('https://salvageunion.io/chassis/mule/'))
      expect(signedOut).toBe(2)
    } finally {
      answers.mockRestore()
      sessionStorage.clear()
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
