/**
 * barHolds — what stands in the Union bar's slots while the app boots
 * (`shell/unionBar.ts`): the search, the account's place and the phone's
 * buttons, as the app will draw them, so the bar is whole from the first paint
 * and nothing in it moves when `UnionBarSlots` puts the live ones in their
 * place. Which account control shows is `ACCOUNT_HINT_SCRIPT`'s to say, as on
 * the reference pages. A picture of the bar, so `inert`.
 */

import type { ReactNode } from 'react'
import { AccountHold, Button } from '../../src/components/index'
import { MobileSearchIsland } from '../../src/components/islands/MobileSearchIsland'
import { SearchIsland } from '../../src/components/islands/SearchIsland'
import { CreateAccountLink } from '../../src/components/unionBar/CreateAccountLink'
import { UnionDrawer } from '../../src/components/unionBar/UnionDrawer'
import { buildAccountCopy } from '../../src/messages/build-account'
import type { UnionSlot } from '../../src/shell/unionSlots'

const SIGN_IN = (
  <Button variant="ghost" size="compact" className="su-union-bar__action su-sign-in">
    {buildAccountCopy('signInWithDiscord')}
  </Button>
)

export const BAR_HOLDS: Record<UnionSlot, ReactNode> = {
  search: <SearchIsland />,
  actions: (
    <>
      {SIGN_IN}
      <CreateAccountLink className="su-union-bar__action su-union-bar__sign-up su-sign-in" />
      <AccountHold />
    </>
  ),
  mobile: (
    <>
      <MobileSearchIsland />
      {SIGN_IN}
      <AccountHold compact />
      <UnionDrawer />
    </>
  )
}
