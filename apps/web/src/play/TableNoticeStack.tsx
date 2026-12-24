/**
 * TableNoticeStack — the one strip a member's Games speak on (r6 A1): it shows
 * the notice that leads (`shownNotices`) and counts the rest, which open under
 * it. `TableNotices` gathers what it shows.
 */

import { useState } from 'react'
import { Button, Callout, capsLabel, cn, Text, tokens } from '../components/index'
import { playCopy } from '../messages/play'
import type { StackedNotice } from './tableNotices.model'
import { shownNotices } from './tableNotices.model'

const STRONG = { fontWeight: tokens.weight.bold } satisfies React.CSSProperties

/** One pinned notice, as the strip draws it. */
export type Notice = StackedNotice & {
  /** What `data-table-notice` names it. */
  kind: 'stop' | 'removed' | 'role' | 'proposal'
  title: string
  body?: string
  /** Its own controls, before Dismiss: Resume, a door. */
  actions?: React.ReactNode
  /** Take it down; the Stop Sign has none. */
  dismiss?: () => void
  /** What makes it a different notice to draw: its words and what its controls allow. */
  sig: string
}

export function NoticeStack({
  notices,
  offline
}: {
  notices: readonly Notice[]
  /** Offline, the word the strip wears: it still shows, read-only (r6 A14). */
  offline?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  const { top, rest } = shownNotices(notices)
  if (top === null) return null
  const more = rest.length > 0 && (
    <>
      <Button
        size="compact"
        aria-expanded={open}
        aria-label={
          open ? playCopy('showFewerNotices') : playCopy('showMoreNotices', { count: rest.length })
        }
        onClick={() => setOpen(!open)}
      >
        {open ? playCopy('showFewer') : playCopy('moreNotices', { count: rest.length })}
      </Button>
      {notices.some(notice => notice.dismiss !== undefined) && (
        <Button
          size="compact"
          onClick={() => {
            for (const notice of [top, ...rest]) notice.dismiss?.()
          }}
        >
          {playCopy('dismissAll')}
        </Button>
      )}
    </>
  )
  return (
    <>
      <NoticeStrip notice={top} more={more} offline={offline} />
      {open && rest.length > 0 && (
        <div className="su-table-notices__more">
          {rest.map(notice => (
            <NoticeStrip key={notice.key} notice={notice} />
          ))}
        </div>
      )}
    </>
  )
}

function NoticeStrip({
  notice,
  more,
  offline
}: {
  notice: Notice
  more?: React.ReactNode
  offline?: string | undefined
}) {
  return (
    <div role="status" data-table-notice={notice.kind}>
      <Callout tone={notice.rank === 'stop' ? 'bad' : 'ink'}>
        <div className="su-table-notice">
          <div className="su-table-notice__text">
            <Text style={STRONG}>{notice.title}</Text>
            {notice.body !== undefined && <Text>{notice.body}</Text>}
          </div>
          <span className="su-table-notice__actions">
            {offline !== undefined && (
              <span className={cn('su-table-notice__offline', capsLabel({ size: 'badge' }))}>
                {offline}
              </span>
            )}
            {notice.actions}
            {notice.dismiss !== undefined && (
              <Button
                size="compact"
                aria-label={playCopy('dismissWhat', { what: notice.title })}
                onClick={notice.dismiss}
              >
                {playCopy('dismiss')}
              </Button>
            )}
            {more}
          </span>
        </div>
      </Callout>
    </div>
  )
}
