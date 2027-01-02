/**
 * LinkThisGame — "Link to Kith.town" for a Campaign from before Campaigns were
 * kept there (kith.md §12): its Mediator presses once in the kit's dialog, and
 * its players and everything in it come along.
 */

import { KITH_SITE } from 'kithtown/kith/core'
import { LinkDialog } from 'kithtown/kith/ui/react/link-dialog'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { buildGamesCopy } from '../../messages/build-games'
import { playKithCopy } from '../../messages/play-kith'
import type { GameCallResult } from '../../replica/roomCalls'
import { roomCall } from '../../replica/roomCalls'
import type { KithSide } from './useKithSide'

export function LinkThisGame({
  gameId,
  onLinked
}: {
  gameId: string
  onLinked: (side: KithSide) => void
}) {
  const [asked, setAsked] = useState<GameCallResult<'kith.start'> | null>(null)
  const [open, setOpen] = useState(false)
  // Kith.town links it once they have signed in there, which a hand-off from here can't do for them.
  const [signIn, setSignIn] = useState(false)
  const start = useServerAction(() => roomCall('kith.start', {}), {
    failure: buildGamesCopy('startNotAsked'),
    reads: true,
    toastId: 'kith-link'
  })
  // The dialog is over the page's toasts, so Try again says its own failure in it.
  const again = useServerAction(() => roomCall('kith.start', {}), {
    failure: buildGamesCopy('startNotAsked'),
    reads: true
  })
  const link = useServerAction(() => roomCall('kith.link', { gameId }), {
    failure: playKithCopy('notLinked')
  })

  async function ask(action: typeof start) {
    link.clearError()
    again.clearError()
    const answer = await action.run()
    if (!answer.ok) return
    setSignIn(false)
    setAsked(answer.value)
    setOpen(true)
  }

  async function press() {
    if (signIn) {
      window.location.assign(`${KITH_SITE}/sign-in/`)
      return
    }
    const answer = await link.run()
    if (!answer.ok) return
    const { signIn: first, ...side } = answer.value
    if (first) return setSignIn(true)
    setOpen(false)
    onLinked(side)
  }

  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          if (!start.pending) void ask(start)
        }}
      >
        {playKithCopy('linkToKith')}
      </Button>
      {/* In the body: inside the page it leaves the top layer as the page folds to a phone's width. */}
      {createPortal(
        <LinkDialog
          className="su-kit-dialog"
          open={open}
          existing
          site={buildGamesCopy('kithSite')}
          keeps={buildGamesCopy('kithSiteKeeps')}
          returns={buildGamesCopy('kithCharactersReturn')}
          linked={asked?.linked ?? false}
          away={asked?.away ?? false}
          signedOut={signIn}
          busy={again.pending || link.pending}
          error={signIn ? playKithCopy('signInFirst') : (again.error ?? link.error ?? undefined)}
          onStLink={() => void press()}
          onStRetry={() => void ask(again)}
          onStCancel={() => setOpen(false)}
        />,
        document.body
      )}
    </>
  )
}
