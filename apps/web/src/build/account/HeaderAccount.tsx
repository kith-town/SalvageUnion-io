import type { CSSProperties } from 'react'
import { SyncBadge } from '../../components/shared/SyncBadge'
import { CreateAccountLink } from '../../components/unionBar/CreateAccountLink'
import { readAccountHint } from '../../lib/accountHint'
import { browserStorage } from '../../lib/accountState'
import { useSync } from '../../replica/syncContext'
import { AppAccountMenu } from './AppAccountMenu'
import { SignInControl } from './SignInControl'

/**
 * What the app puts in the masthead's app slots (`UnionBarSlots`' `actions`,
 * `mobileActions` and `drawerExtra`) — the account, wired to the Worker here so
 * `src/components` stays persistence-agnostic. Your Games are a tab of their own
 * (ADR-066), so the bar carries no Games menu:
 *
 * | Where                      | Signed in                | Signed out           |
 * | -------------------------- | ------------------------ | -------------------- |
 * | desktop, at the bar's end  | name + avatar ▾          | Sign in, Create account |
 * | mobile header row          | avatar                   | Sign in              |
 * | mobile drawer, top         | —                        | Create account       |
 *
 * Mobile is split because the row beside the hamburger has room for one
 * control and no more: Sign in, and once signed in the avatar in its place.
 */

/** The avatar, the sync badge's dot pinned to its corner. */
const AVATAR = { display: 'inline-flex', position: 'relative' } satisfies CSSProperties

/**
 * Whether the bar shows the account: signed in, or connecting on a browser
 * that remembers who was (`readAccountHint`), so Sign in never flashes up on a
 * signed-in player's load and pushes the bar along.
 */
function useShowsAccount(): boolean {
  const { status } = useSync()
  return (
    status === 'live' ||
    status === 'offline' ||
    (status === 'syncing' && readAccountHint(browserStorage()) !== null)
  )
}

/** Desktop, at the bar's end: the sync badge and the account menu (or sign-in). */
export function HeaderActions() {
  if (useShowsAccount()) {
    return (
      <>
        <SyncBadge />
        <AppAccountMenu />
      </>
    )
  }
  return (
    <>
      <SignInControl inBar returnHere />
      <CreateAccountLink className="su-union-bar__action su-union-bar__sign-up" />
    </>
  )
}

/** Mobile header row: the avatar-only account menu, the sync badge a dot on it; signed out, Sign in. */
export function HeaderMobileActions() {
  if (!useShowsAccount()) return <SignInControl inBar returnHere />
  return (
    <span style={AVATAR}>
      <AppAccountMenu compact />
      <SyncBadge dot />
    </span>
  )
}

/** Mobile drawer: Create account while nobody is signed in; the header row has Sign in. */
export function HeaderDrawerAccount() {
  if (useShowsAccount()) return null
  return <CreateAccountLink variant="default" />
}
