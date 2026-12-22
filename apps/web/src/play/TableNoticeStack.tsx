/**
 * The table's one strip (`TableNotices`, r6 A1): the Stop Sign, a proposal,
 * whose turn it is, the Mediator's alert and the table's news share it. It
 * shows one (`shownNotices`: the Stop Sign, then what waits on an answer, then
 * the newest), counts the rest behind "N more", which opens them in place, and
 * offers Dismiss all. A Mediator's message among the rest that nobody pressed Got
 * it on says its first words there, and Dismiss all leaves
 * it until the list is open. Controls a notice carries for the whole strip (End my
 * turn) stay on it whichever notice leads, so the turn ends one Tab away
 * (r6 A13). On a Play screen it has one fixed height under the bar
 * (`fixed`), and a notice arriving or leaving moves nothing; "N more" opens
 * the list below it, never over the step it is about (r7 A1). There a notice
 * reads in two lines on a phone, one from `lg`, and a press on its words opens
 * it whole in place, its controls wrapping under them (r8 A1). The ruling's other choice
 * (`stripRuling.model.ts`, `lines`) draws every notice as its own one-line banner.
 *
 * A notice's frame and its controls come from its severity (K19,
 * `severityOf`): a `heed` notice offers Got it, and once pressed reads as a
 * quiet line with no frame until it ends; a `note` offers Dismiss.
 */

import { useState } from 'react'
import { truncate } from 'salvageunion-reference'
import { Button, Callout, capsLabel, cn, Text, tokens } from '../components/index'
import { playCopy } from '../messages/play'
import { NOTICE_LAYOUT } from './stripRuling.model'
import type { StackedNotice } from './tableNotices.model'
import { severityOf, shownNotices, stackNotices, toneOf, YOUR_TURN_ID } from './tableNotices.model'

/** How many characters of the Mediator's message its button holds. */
const FIRST_WORDS = 32

const STRONG = { fontWeight: tokens.weight.bold } satisfies React.CSSProperties

/** One pinned notice, as the strip draws it. */
export type Notice = StackedNotice & {
  /** What `data-table-notice` names it. */
  kind:
    | 'stop'
    | 'removed'
    | 'turn'
    | 'proposal'
    | 'alert'
    | 'role'
    | 'session'
    | 'session-ended'
    | 'event'
    // The viewer's own unit at 0, its Critical roll to make (r7 A1).
    | 'down'
    // A Downtime step waiting on the viewer, off the Play screen (r6 C5).
    | 'downtime'
    // The boarded Mech at its Heat Capacity: the Heat Check is due (r6 A6).
    | 'heat'
    // The Mediator is holding the table (ADR-068 §4).
    | 'hold'
    // A roll the Mediator asked of the viewer's seat (ADR-068 §4).
    | 'ask'
  title: string
  body?: string
  /** Its own controls, before Dismiss: Accept and Decline, a door. */
  actions?: React.ReactNode
  /** Controls kept on the strip whichever notice leads it: End my turn (r6 A13). */
  carry?: React.ReactNode
  /** A `note`'s Dismiss: take it down. */
  dismiss?: () => void
  /** A `heed`'s Got it (K19): it stays, quiet, until it ends. */
  acknowledge?: () => void
  /** What makes it a different notice to draw: its words and what its controls allow. */
  sig: string
}

export function NoticeStack({
  notices,
  fixed = false,
  offline
}: {
  notices: readonly Notice[]
  /** A Play screen's strip: one height, the list opened below it (r6 A1, r7 A1). */
  fixed?: boolean
  /** Offline, the word the strip wears: it still shows, read-only (r6 A14). */
  offline?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  if (NOTICE_LAYOUT === 'lines') {
    return (
      <>
        {stackNotices(notices).map(notice => (
          <NoticeStrip
            key={notice.key}
            notice={notice}
            line
            offline={offline}
            id={notice.carry !== undefined ? YOUR_TURN_ID : undefined}
          />
        ))}
      </>
    )
  }
  const { top, rest } = shownNotices(notices)
  if (top === null) return null
  // End my turn stays on the strip under whatever leads it (r6 A13).
  const carried = rest.find(notice => notice.carry !== undefined)
  // The Mediator's message behind another notice, still unheard: never only a count.
  const unread = open ? undefined : rest.find(isUnread)
  // The message's words, after how many wait when it is not the only one.
  const counted = (words: string) =>
    rest.length === 1 ? words : `${playCopy('moreNotices', { count: rest.length })} · ${words}`
  const clearable = [top, ...rest].filter(
    notice => clearOf(notice) !== undefined && (open || notice === top || !isUnread(notice))
  )
  const more =
    rest.length === 0 ? null : (
      <>
        <Button
          size="compact"
          aria-expanded={open}
          aria-label={
            open
              ? playCopy('showFewerNotices')
              : unread !== undefined
                ? counted(`${unread.title}: ${unread.body ?? ''}`)
                : playCopy('showMoreNotices', { count: rest.length })
          }
          onClick={() => setOpen(!open)}
        >
          {open
            ? playCopy('showFewer')
            : unread !== undefined
              ? counted(truncate(unread.body ?? unread.title, FIRST_WORDS))
              : playCopy('moreNotices', { count: rest.length })}
        </Button>
        {clearable.length > 0 && (
          <Button
            size="compact"
            onClick={() => {
              for (const notice of clearable) clearOf(notice)?.()
            }}
          >
            {playCopy('dismissAll')}
          </Button>
        )}
      </>
    )
  const turnId = top.carry !== undefined || carried !== undefined ? YOUR_TURN_ID : undefined
  return (
    <>
      <NoticeStrip
        // A new notice leading the strip opens cut to its lines again.
        key={top.key}
        notice={top}
        line={fixed}
        carried={carried?.carry}
        more={more}
        offline={offline}
        id={turnId}
      />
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

/** Whether a notice is the Mediator's message, not yet answered with Got it. */
const isUnread = (notice: Notice) => notice.kind === 'alert' && notice.acknowledged !== true

/** What clears a notice from the strip's lead (K19): a note's Dismiss, an unheard heed's Got it. */
function clearOf(notice: Notice): (() => void) | undefined {
  switch (severityOf(notice.rank)) {
    case 'note':
      return notice.dismiss
    case 'heed':
      return notice.acknowledged === true ? undefined : notice.acknowledge
    default:
      return undefined
  }
}

function NoticeStrip({
  notice,
  carried,
  more,
  line = false,
  offline,
  id
}: {
  notice: Notice
  /** Another notice's strip-wide controls (End my turn), kept on this one. */
  carried?: React.ReactNode
  more?: React.ReactNode
  /** One line: the title, the body after it on the same line (r6 A1). */
  line?: boolean
  offline?: string | undefined
  id?: string | undefined
}) {
  // Cut to its lines, a press on the words opens the notice whole in place (r8 A1).
  const [whole, setWhole] = useState(false)
  const severity = severityOf(notice.rank)
  const quiet = severity === 'heed' && notice.acknowledged === true
  const words = quiet ? (
    <Text variant="note">
      {notice.body === undefined ? notice.title : `${notice.title} · ${notice.body}`}
    </Text>
  ) : (
    <>
      <Text style={STRONG}>{notice.title}</Text>
      {notice.body !== undefined && <Text>{notice.body}</Text>}
    </>
  )
  const clear = clearOf(notice)
  const body = (
    <div className="su-table-notice">
      {line ? (
        // A native disclosure: its words are its summary, open it reads whole.
        <details
          className="su-table-notice__words"
          open={whole}
          onToggle={event => setWhole(event.currentTarget.open)}
        >
          <summary className="su-table-notice__text">{words}</summary>
        </details>
      ) : (
        <div className="su-table-notice__text">{words}</div>
      )}
      <span className="su-table-notice__actions">
        {offline !== undefined && (
          <span className={cn('su-table-notice__offline', capsLabel({ size: 'badge' }))}>
            {offline}
          </span>
        )}
        {notice.actions ?? notice.carry}
        {carried}
        {clear !== undefined && (
          <Button
            size="compact"
            aria-label={playCopy(severity === 'heed' ? 'gotItWhat' : 'dismissWhat', {
              what: notice.title
            })}
            onClick={clear}
          >
            {playCopy(severity === 'heed' ? 'gotIt' : 'dismiss')}
          </Button>
        )}
        {more}
      </span>
    </div>
  )
  return (
    <div
      role="status"
      data-table-notice={notice.kind}
      data-severity={severity}
      data-acknowledged={quiet ? '' : undefined}
      data-line={line ? '' : undefined}
      data-whole={line && whole ? '' : undefined}
      id={id}
    >
      {/* Heard, it is still so, said without a frame (K19). */}
      {quiet ? body : <Callout tone={toneOf(notice.rank)}>{body}</Callout>}
    </div>
  )
}
