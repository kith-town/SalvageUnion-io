import { useNavigate } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import { useEffect, useRef } from 'react'
import { Text } from '../../components/index'
import { returnTo } from '../../lib/account/returnTo'
import { clearAccountHint } from '../../lib/accountHint'
import { noteSignOut, signIn } from '../../lib/auth/session'
import { localStore } from '../../lib/safeLocalStorage'
import { buildAccountCopy } from '../../messages/build-account'
import { useSync } from '../../replica/syncContext'
import {
  owedSignOutNotice,
  saySignOutNotice,
  unmarkSignOutNotice
} from '../../runtime/signOutNotice'
import { useSignOut } from './useSignOut'

/**
 * The two doors the SRD's Union bar opens into the app. The SRD has no
 * backend, so its Sign in and its account menu's Sign out cannot touch the
 * session themselves: they link here, and these act once the session is known.
 *
 * - `/sign-in` starts Discord's round trip, which lands in the Training Bay; a player
 *   already signed in goes straight there.
 * - `/sign-out?to=…` ends the session, then goes back to the SRD page the menu
 *   was opened on (`returnTo` keeps that to this site or the SRD).
 */

/** The page body's gutters, without its measure or its head and foot. */
const HANDOFF = { maxWidth: 'none', paddingBlock: 0 } satisfies CSSProperties

function Handoff({ children }: { children: string }) {
  return (
    <main className="su-page-body" style={HANDOFF}>
      <Text variant="hint">{children}</Text>
    </main>
  )
}

export function SignInHandoff() {
  const { status } = useSync()
  const navigate = useNavigate()
  const started = useRef(false)

  useEffect(() => {
    if (status === 'syncing' || started.current) return
    started.current = true
    if (status === 'signedOut') {
      // Discord's page replaces this one, by way of the Worker.
      signIn()
    } else {
      void navigate({ to: '/', replace: true })
    }
  }, [status, navigate])

  return <Handoff>{buildAccountCopy('signingInWithDiscord')}</Handoff>
}

export function SignOutHandoff({ to }: { to?: string }) {
  const { status } = useSync()
  const page = returnTo(to, window.location.href)
  const signOut = useSignOut({ back: page })
  const navigate = useNavigate()
  const started = useRef(false)

  useEffect(() => {
    // Wait for the session to load: signing out before it has would leave the
    // server's session behind.
    if (status === 'syncing' || started.current) return
    started.current = true
    if (status === 'signedOut') {
      // The session lapsed before the press: only the bar's name is left to
      // clear, and the press to note. Edits still waiting stay for the next sign-in (`ReplicaSync`).
      clearAccountHint(localStore())
      void noteSignOut().then(noted => {
        if (noted) {
          // That an earlier press was not noted is no longer so.
          if (owedSignOutNotice() === 'signOutNotNoted') unmarkSignOutNotice()
          window.location.replace(page)
          return
        }
        // The page passed through has nothing to say it on.
        void navigate({ to: '/', replace: true })
        // Work still in this browser, owed from a sign-out a reload cut short, matters more.
        saySignOutNotice(owedSignOutNotice() ?? 'signOutNotNoted')
      })
      return
    }
    // It goes on from here itself.
    void signOut()
  }, [status, signOut, page, navigate])

  return <Handoff>{buildAccountCopy('signingOut')}</Handoff>
}
