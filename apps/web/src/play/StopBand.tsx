/**
 * StopBand — a Campaign's raised Stop Sign, as every member sees it on every
 * page of the site: the sign's own red across the page under the header (the
 * kit's `stop-notice`), staying at the top as the page scrolls. The app's root
 * draws one for each of the viewer's Campaigns (`TableNotices`), and the
 * Reference's pages do too, for someone signed in (`StopBandIsland`).
 *
 * It says nothing of who pressed: the Mediator alone may ask, and whoever
 * pressed or runs the table may lift it.
 */

import { StopNotice } from 'kithtown/ui/react/stop-notice'
import { useEffect } from 'react'
import { playCopy } from '../messages/play'
import { playSafetyCopy } from '../messages/play-safety'
import { pausedTitle, resumedTitle } from './tableNotices.model'
import { useStopSign } from './useStopSign'

export function StopBand({ gameId, gameName }: { gameId: string; gameName: string }) {
  const sign = useStopSign(gameId)
  const up = sign?.shown === true
  usePausedTitle(up)
  if (sign === null || !up) return null
  const more = [
    ...(sign.mine ? [playSafetyCopy('pausedYours')] : []),
    ...(sign.missed ? [playSafetyCopy('notInDiscord')] : []),
    ...(sign.offline ? [playSafetyCopy('offlineBand')] : [])
  ]
  return (
    <div className="su-stop-band" data-table-notice="stop" data-print="hide">
      <StopNotice
        band
        game={gameName}
        by={sign.by}
        mayLift={sign.mayLift}
        busy={sign.pending || !sign.canWrite}
        onStResume={sign.lift}
      >
        {more.length > 0 && <span>{more.join(' ')}</span>}
      </StopNotice>
    </div>
  )
}

/** While a sign is up it names the tab too, whatever the page sets as its title. */
function usePausedTitle(paused: boolean): void {
  useEffect(() => {
    if (!paused) return
    const prefix = playCopy('pausedTitlePrefix')
    const wear = () => {
      const next = pausedTitle(document.title, prefix)
      if (next !== document.title) document.title = next
    }
    wear()
    const title = document.querySelector('title')
    const watch = typeof MutationObserver === 'undefined' ? null : new MutationObserver(wear)
    if (title !== null)
      watch?.observe(title, { childList: true, characterData: true, subtree: true })
    watch?.observe(document.head, { childList: true })
    return () => {
      watch?.disconnect()
      document.title = resumedTitle(document.title, prefix)
    }
  }, [paused])
}
