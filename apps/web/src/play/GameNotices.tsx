/**
 * GameNotices — one Game's notices for the strip every app screen shows
 * (`TableNotices`): the Stop Sign, which also renames the tab, "You now
 * mediate" after a hand over, and the proposals waiting for the viewer, with
 * the way to the Game's page, where they are answered. A change someone else made to the viewer's own
 * unit is a toast (`useTableToasts`), and so is losing the Mediator's role
 * (r3 A4).
 */

import { gamePath } from 'game-domain/entityKinds'
import { useEffect, useRef, useState } from 'react'
import { Button, toast } from '../components/index'
import { playCopy } from '../messages/play'
import { playSafetyCopy } from '../messages/play-safety'
import { useTableRead } from '../replica/useTable'
import { proposalChange } from './proposalAnswer.model'
import { StopSignActions } from './StopSign'
import type { Notice } from './TableNoticeStack'
import { lostRole, pausedTitle, pinnedRole, resumedTitle } from './tableNotices.model'
import { rememberRole, seenRoles } from './tableNoticesDom.model'
import { useStopSign } from './useStopSign'
import { useTableToasts } from './useTableToasts'

/** One Game's notices, as its own reads make them, reported up to `TableNotices`. */
export function GameNotices({
  gameId,
  gameName,
  mediator,
  viewerId,
  ownPage,
  report
}: {
  gameId: string
  gameName: string
  mediator: boolean
  viewerId: string
  /** The Game's own page is open. */
  ownPage: boolean
  /** Hand the strip this Game's notices (`TableNotices`). */
  report: (gameId: string, notices: readonly Notice[]) => void
}) {
  const sign = useStopSign(gameId)
  const events = useTableRead('changeLog.events', { gameId })
  const pending = useTableRead('ops.pending', { gameId }) ?? []
  const [, redraw] = useState(0)
  useTableToasts({ events, viewerId, gameId, gameName })

  // The role taken from the viewer, by a handover (r3 A4): said once, as it happens.
  const mediated = useRef<boolean | null>(null)
  useEffect(() => {
    const before = mediated.current
    mediated.current = mediator
    if (!lostRole(before, mediator, gameId)) return
    toast(playCopy('youNoLongerMediate'), { id: `table-role-${gameId}`, description: gameName })
  }, [mediator, gameId, gameName])

  // The Stop Sign names the tab, whatever screen set its title.
  const paused = sign?.shown === true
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

  // A hand over made the viewer the Mediator: pinned while they still are.
  const role = mediator
    ? pinnedRole(events ?? [], new Set(seenRoles()), viewerId, Date.now())
    : null

  // The page a notice is about, one press away (r3 A4); not on that page itself.
  const door = ownPage ? undefined : (
    <Button variant="primary" size="compact" href={gamePath(gameId)}>
      {playCopy('openCampaign')}
    </Button>
  )

  const notices: Notice[] = []
  // The Stop Sign leads the strip (r6 A1): the table's state, never folded.
  if (sign !== null && paused) {
    notices.push({
      key: `stop:${gameId}`,
      kind: 'stop',
      rank: 'stop',
      ts: 0,
      title: playCopy('pausedIn', { game: gameName }),
      body: [
        playSafetyCopy(sign.mine ? 'pausedYours' : 'pausedBody'),
        ...(sign.missed ? [playSafetyCopy('notInDiscord')] : [])
      ].join(' '),
      actions: <StopSignActions sign={sign} />,
      sig: `stop:${gameId}:${sign.by}:${sign.mine}:${sign.missed}:${sign.mayLift}:${sign.canWrite}:${sign.pending}`
    })
  }
  if (role !== null) {
    notices.push({
      key: `role:${role._id}`,
      kind: 'role',
      rank: 'role',
      ts: role.ts,
      title: playCopy('youNowMediateIn', { game: gameName }),
      body: playCopy('youNowMediateBody'),
      actions: door,
      dismiss: () => {
        rememberRole(role._id)
        redraw(n => n + 1)
      },
      sig: `role:${role._id}:${ownPage}`
    })
  }
  // On the Game's page the proposals themselves stand (`ProposalInbox`).
  const [first] = pending
  if (first !== undefined && !ownPage) {
    const body =
      pending.length === 1
        ? `${first.targetName ?? first.entityType} · ${proposalChange(first)}`
        : playCopy('proposalsWait', { count: pending.length })
    notices.push({
      key: `proposals:${gameId}`,
      kind: 'proposal',
      rank: 'news',
      ts: Math.max(...pending.map(p => p.ts)),
      title: playCopy('proposalIn', { game: gameName }),
      body,
      actions: door,
      sig: `proposals:${gameId}:${body}`
    })
  }
  // After every render: the strip redraws only when a notice's `sig` changed.
  useEffect(() => {
    report(gameId, notices)
  })
  useEffect(() => () => report(gameId, []), [gameId, report])
  return null
}
