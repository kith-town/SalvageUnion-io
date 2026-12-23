import { useNavigate } from '@tanstack/react-router'
import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Text } from '../../components/index'
import { returnTo } from '../../lib/account/returnTo'
import { clearAccountHint } from '../../lib/accountHint'
import { leavingKith } from '../../lib/auth/leavingKith'
import { signIn } from '../../lib/auth/session'
import { forgetSignOutPress, signOutPressed } from '../../lib/auth/signOutPress'
import { localStore } from '../../lib/safeLocalStorage'
import { buildAccountCopy } from '../../messages/build-account'
import { useSync } from '../../replica/syncContext'
import { owedSignOutNotice } from '../../runtime/signOutNotice'
import { goByKith } from './goByKith.model'
import { pathOf, useSignOut } from './useSignOut'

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
  // Another site's link ends nothing on Kith.town. A notice still owed is of a press here
  // too, whose trip there a reload cut short.
  const [pressedHere] = useState(() => signOutPressed() || owedSignOutNotice() !== undefined)
  const signOut = useSignOut({ back: page, kithToo: pressedHere })
  const navigate = useNavigate()
  const started = useRef(false)

  useEffect(() => {
    // Wait for the session to load: signing out before it has would leave the
    // server's session behind.
    if (status === 'syncing' || started.current) return
    started.current = true
    if (status === 'signedOut') {
      // The session lapsed before the press: only the bar's name is left to
      // clear. Edits still waiting stay for the next sign-in (`ReplicaSync`).
      clearAccountHint(localStore())
      // Kith.town's own session may well stand, and would sign them straight back in.
      const leaveKith = pressedHere ? leavingKith() : null
      if (leaveKith === null) window.location.replace(page)
      else
        void goByKith(leaveKith, pathOf(page), { replace: true }).then(going => {
          if (!going) void navigate({ to: '/', replace: true })
        })
      return
    }
    // It goes on from here itself; staying signed in takes the press back.
    void signOut().then(forgetSignOutPress)
  }, [status, signOut, page, pressedHere, navigate])

  return <Handoff>{buildAccountCopy('signingOut')}</Handoff>
}
