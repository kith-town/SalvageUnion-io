/**
 * ChangeLogDrawer — the per-entity Change Log (provenance), shown behind the
 * sheet's overflow menu, never inline in the sheet body (ADR-021 / ADR-022).
 *
 * The Live Sheet is the Free-Edit surface: it shows current state, and the full
 * history of _how_ that state got there lives one tap away. Entries are the
 * server's (`changeLog.forEntity`), newest first: edits from every device,
 * ownership changes, and the Mediator's proposals, applied or still pending.
 * The log itself is never mutated from the UI: a change's button (every
 * line's) is a new write that reverses that one change on the sheet as it is
 * now (r3 B1). The log reads as the sheet's story (r6 E14, `logStory`): a
 * change taken back leaves it and a redo puts it back, and quick taps on one
 * value read as one line. Each line is a sentence, under the day it was made.
 */

import type { EntityRef } from 'game-domain/schemas/entity'
import type { CSSProperties, ReactNode } from 'react'
import { useLayoutEffect, useRef } from 'react'
import { FeedLine, FeedList, FeedTime } from '../../components/app'
import { Button, EmptyState, ModalShell, Pending, Text, tokens } from '../../components/index'
import { formatDayHeading } from '../../lib/formatDate'
import { buildSheetCopy } from '../../messages/build-sheet'
import { useSync } from '../../replica/syncContext'
import { useEntityLog } from '../../replica/useEntityLog'
import { DashGroup } from '../dash/Dash'
import type { LogChange, Reversal } from './changeLog.model'
import { logChanges, reversal, reversible, splitJustNow } from './changeLog.model'
import { logStory } from './changeStory.model'
import type { LogDefaults } from './logLines.model'
import { lineSentence } from './logLines.model'

/** The log's own props (its drawer adds the open state and the unit's name). */
export type ChangeLogProps = Pick<
  ChangeLogDrawerProps,
  'entityType' | 'entityId' | 'onRestore' | 'defaults'
>

type ChangeLogDrawerProps = {
  entityType: EntityRef['type']
  entityId: string
  entityName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Reverse one change, and only it: every line offers it as Undo. Absent where the viewer may not write.
   */
  onRestore?: ((change: LogChange, did: Reversal) => void) | undefined
  /** What an absent value stood for, by field: a full pool, an empty tally. */
  defaults?: LogDefaults | undefined
}

/** "From Play · Squeeze It In": where a rule's write came from, and what for. */
function origin(change: LogChange): string | undefined {
  if (!change.from) return change.did ? buildSheetCopy('logForDid', { did: change.did }) : undefined
  const from = buildSheetCopy(change.from === 'play' ? 'logFromPlay' : 'logFromDowntime')
  return change.did ? buildSheetCopy('logFromDid', { from, did: change.did }) : from
}

/** What a sentence leaves out, said quietly under it: whose it was where not the player's, a pinned maximum, where a rule wrote it from, a proposal unanswered. */
function asides(change: LogChange): string {
  return [
    change.gmEdit ? buildSheetCopy('mediatorEdit') : undefined,
    change.kind === 'override' ? buildSheetCopy('override') : undefined,
    origin(change),
    change.state === 'proposed' ? buildSheetCopy('proposed') : undefined
  ]
    .filter(Boolean)
    .join(' · ')
}

const MUTED = {
  color: tokens.themed.wkMuted,
  fontSize: tokens.fontSize.body
} satisfies CSSProperties

/** The log's runs ("Just now", then a run a day), and each run. */
const RUNS = { display: 'grid', gap: tokens.space[20] } satisfies CSSProperties

/** A change's lines stack, each whole. */
const LINES = { display: 'grid', gap: tokens.space[4] } satisfies CSSProperties

/** The nearest ancestor that scrolls: the dialog's body. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at)
    if (overflowY === 'auto' || overflowY === 'scroll') return at
  }
  return null
}

function ChangeLogEntries({ entityType, entityId, onRestore, defaults }: ChangeLogProps) {
  const entries = useEntityLog(entityType, entityId)
  // What the log held when the dialog opened: later changes go above it, under
  // "Just now", and these keep their place (r4 E2).
  const seen = useRef<ReadonlySet<string> | null>(null)
  const earlierRef = useRef<HTMLDivElement>(null)
  const earlierTop = useRef<number | null>(null)
  // A line that arrives above pushes the rest down: the dialog scrolls by as
  // much, so the line under the pointer is still the one under it.
  useLayoutEffect(() => {
    const el = earlierRef.current
    if (!el) return
    const top = el.offsetTop
    const was = earlierTop.current
    earlierTop.current = top
    if (was === null || top === was) return
    const scroller = scrollerOf(el)
    if (scroller) scroller.scrollTop += top - was
  })

  if (entries === undefined) return <Pending />
  if (entries.length === 0) {
    return <EmptyState variant="inline" body={buildSheetCopy('noChangesRecordedYetEdits')} />
  }
  // The story, not the tap stream (r6 E14): undone changes leave it, runs merge.
  const changes = logStory(logChanges(entries, defaults))
  seen.current ??= new Set(changes.map(change => change.id))
  const { justNow, earlier } = splitJustNow(changes, seen.current)
  const line = (change: LogChange) => {
    const said = change.lines.map(each => ({ key: each.key, text: lineSentence(each) }))
    const aside = asides(change)
    return (
      <FeedLine
        key={change.id}
        end={
          <>
            <FeedTime ts={change.ts} format="time" />
            {/* Every line offers its way back (r6 E14); a change taken back has
                left the story, so a second press can never put a second copy on. */}
            {onRestore && reversible(change) && (
              <Button
                size="compact"
                // Each button names its own change: ten "Undo" read apart.
                aria-label={buildSheetCopy('undoNamed', {
                  what: said.map(({ text }) => text).join(', ')
                })}
                onClick={() => onRestore(change, reversal(change, defaults))}
              >
                {buildSheetCopy('undo')}
              </Button>
            )}
          </>
        }
      >
        <span style={LINES}>
          {said.map(({ key, text }) => (
            <span key={key}>{text}</span>
          ))}
          {aside && <span style={MUTED}>{aside}</span>}
        </span>
      </FeedLine>
    )
  }
  const now = Date.now()
  return (
    <div style={RUNS}>
      {justNow.length > 0 && (
        <LogRun title={buildSheetCopy('logJustNow')}>{justNow.map(line)}</LogRun>
      )}
      <div ref={earlierRef} style={RUNS}>
        {byDay(earlier, now).map(({ day, changes: ofDay }) => (
          <LogRun key={day} title={day}>
            {ofDay.map(line)}
          </LogRun>
        ))}
      </div>
    </div>
  )
}

/** The changes under the day each was made on, in the log's order. */
function byDay(
  changes: readonly LogChange[],
  now: number
): { day: string; changes: LogChange[] }[] {
  const days = new Map<string, LogChange[]>()
  for (const change of changes) {
    const day = formatDayHeading(change.ts, now)
    days.set(day, [...(days.get(day) ?? []), change])
  }
  return [...days].map(([day, ofDay]) => ({ day, changes: ofDay }))
}

/** A run of the log under its heading: "Just now", or its day. */
function LogRun({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="su-feed-day">{title}</h3>
      <FeedList plain>{children}</FeedList>
    </section>
  )
}

type ChangeLogPanelProps = Omit<ChangeLogDrawerProps, 'open' | 'onOpenChange' | 'entityName'>

/** The Change Log's entries, or why they wait for a connection: the drawer's body and the Log page's. */
function ChangeLogBody({ entityType, entityId, onRestore, defaults }: ChangeLogPanelProps) {
  const { status } = useSync()
  // Whether the entries MOUNT: they read the unit's room, so they render only on a live connection, as the Share dialog's
  // live panel does.
  return (
    <div>
      {status === 'live' ? (
        <ChangeLogEntries
          entityType={entityType}
          entityId={entityId}
          onRestore={onRestore}
          defaults={defaults}
        />
      ) : (
        <Text variant="note">{buildSheetCopy('theChangeLogIsKept')}</Text>
      )}
    </div>
  )
}

/** The Change Log as the sheet's Log page (`?tab=log`), the same entries as the drawer's. */
export function ChangeLogPanel(props: ChangeLogPanelProps) {
  return (
    <DashGroup title={buildSheetCopy('changeLog')}>
      <ChangeLogBody {...props} />
    </DashGroup>
  )
}

export function ChangeLogDrawer({
  entityType,
  entityId,
  entityName,
  open,
  onOpenChange,
  onRestore,
  defaults
}: ChangeLogDrawerProps) {
  return (
    <ModalShell
      open={open}
      onOpenChange={onOpenChange}
      title={buildSheetCopy('changeLog')}
      subtitle={entityName}
      tone={entityType}
      width="default"
      description={buildSheetCopy('changeHistoryFor', { entityName })}
    >
      <ChangeLogBody
        entityType={entityType}
        entityId={entityId}
        onRestore={onRestore}
        defaults={defaults}
      />
    </ModalShell>
  )
}
