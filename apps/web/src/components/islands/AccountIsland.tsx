import { ACCOUNT_HREF, signOutHref } from '../../lib/accountBar'
import { readAccountHint } from '../../lib/accountHint'
import { browserStorage } from '../../lib/accountState'
import { appPath } from '../../lib/appBase'
import { markSignOutPress } from '../../lib/auth/signOutPress'
import { clientSwap } from '../../runtime/clientSwap'
import { AccountMenu } from '../index'
import { IslandErrorBoundary } from './IslandErrorBoundary'

/**
 * The shared account menu in the SRD's Union bar, the one the app's bar
 * shows. Mounted only while somebody is signed in (`lib/accountBar.ts`); the
 * name and avatar are the account hint's. Your account and Sign out are
 * the app's: the SRD cannot touch the session.
 */
function AccountIslandBody({ compact }: { compact: boolean }) {
  const hint = readAccountHint(browserStorage())
  if (hint === null) return null
  return (
    <IslandErrorBoundary>
      <AccountMenu
        name={hint.name}
        avatarUrl={hint.avatarUrl}
        compact={compact}
        onGames={() => window.location.assign(appPath('/campaigns/'))}
        onTrainingBay={() => window.location.assign(appPath('/'))}
        onAccount={() => window.location.assign(ACCOUNT_HREF)}
        onSignOut={() => {
          markSignOutPress()
          window.location.assign(signOutHref(window.location.href))
        }}
      />
    </IslandErrorBoundary>
  )
}

/** At the bar's end on a desktop: avatar and name. */
function AccountIsland() {
  return <AccountIslandBody compact={false} />
}

/**
 * In the phone's header row, beside the hamburger: the avatar alone. Its own
 * island rather than a `compact` prop, because chrome takes no props: a prop
 * here would put a props script on every page.
 */
function AccountAvatarIsland() {
  return <AccountIslandBody compact />
}

/** The islands as Astro hydrates them, swapped in over nothing (`clientSwap`). */
export const AccountIslandClient = clientSwap('AccountIsland', AccountIsland)
export const AccountAvatarIslandClient = clientSwap('AccountAvatarIsland', AccountAvatarIsland)
