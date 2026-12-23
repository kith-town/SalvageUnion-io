/**
 * GameKith — the Game's Kith.town tab: everything of Kith.town's on the page
 * stands here and nowhere else (Jrvs, Dec 23; ADR-070).
 * Kith.town keeps the Game's schedule underneath: a Game made here gets its
 * Kith.town side on its own, so nobody pastes or links anything. Linked,
 * every member sees the kit's Kith section (`<st-campaign-card
 * variant="member">`, the same on every site): next session and who is
 * coming, their answer when they have a seat, the Discord channel, what is
 * coming up and the last recap, with a way onto kith.town. The Game's crew,
 * seats and play stay here: Kith.town away, the section says so and the Game
 * plays on.
 *
 * Every Game's page says it is powered by kith.town (Jrvs, Dec 15), linked or not.
 */

import { KITH_SITE } from 'kithtown/kith/core'
import type { CampaignCardAnswerDetail } from 'kithtown/kith/ui/react/campaign-card'
import { CampaignCard, memberCampaign } from 'kithtown/kith/ui/react/campaign-card'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { FieldError } from '../../components/app'
import { Button, InlineRef, SlabSection, Text } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playKithCopy } from '../../messages/play-kith'
import { useAwaited } from '../../replica/awaited'
import { useGamesCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useSettled } from '../useSettled'
import { HUB_BODY } from './hubStyles.model'
import type { KithSide as Side } from './useKithSide'

/** Where a Game not yet on Kith.town points. */
const KITH_HOME = `${KITH_SITE}/`

/** The Hide control's room, while what it hides is unknown. */
const HELD = { visibility: 'hidden' } satisfies CSSProperties

/** Loads the kit's element; a failed load (a stale deploy) leaves the wrapper's plain host. */
function define(): Promise<unknown> {
  return import('kithtown/kith/ui/campaign-card').catch(() => undefined)
}

/** Why the section has no campaign to show, in Kith.town's words where it gave some. */
function whyNot(side: Side, mediator: boolean): string {
  if (side.why === 'setup') return playKithCopy('notOnKithYet')
  if (side.why === 'away') return playKithCopy('kithAway')
  if (side.says !== undefined) return `${side.says} ${playKithCopy('playsOn')}`
  return playKithCopy(mediator ? 'notShownMediator' : 'notShownPlayer')
}

export function GameKith({
  gameId,
  mediator,
  kith
}: {
  gameId: string
  mediator: boolean
  /** The Game's Kith side, as `useKithSide` reads it. */
  kith: readonly [Side | null | undefined, (side: Side | null | undefined) => void]
}) {
  const [side, setSide] = kith
  // Kith.town is another site: the page waits for it half as long as for its own rooms.
  const answered = useSettled(side !== undefined)
  useAwaited(!answered)
  // Not read (no connection, or the call failed): the tab says so.
  if (side === null)
    return (
      <SlabSection
        as="h2"
        id="kith-heading"
        title={playKithCopy('kith')}
        panel
        bodyStyle={HUB_BODY}
      >
        <Text variant="note">{playKithCopy('kithAway')}</Text>
      </SlabSection>
    )
  // While it is asked, the section stands at its unlinked height.
  if (side === undefined)
    return (
      <SlabSection
        as="h2"
        id="kith-heading"
        title={playKithCopy('kith')}
        panel
        bodyStyle={HUB_BODY}
      >
        {mediator && (
          <span aria-hidden="true" style={HELD}>
            <Button size="compact" disabled>
              {playKithCopy('hide')}
            </Button>
          </span>
        )}
        <Text variant="hint">{playKithCopy('poweredByKith')}</Text>
      </SlabSection>
    )
  const { table } = side
  // Hidden by the Mediator: nothing for players; the Mediator gets the way back.
  if (side.hidden === true) {
    if (!mediator) return null
    return (
      <SlabSection
        as="h2"
        id="kith-heading"
        title={playKithCopy('kith')}
        panel
        bodyStyle={HUB_BODY}
      >
        <Text variant="note">{playKithCopy('hiddenKith')}</Text>
        <KithHide gameId={gameId} hidden onSide={setSide} />
      </SlabSection>
    )
  }
  const powered = (
    <Text variant="hint">
      <InlineRef href={table?.url ?? KITH_HOME} target="_blank" rel="noopener">
        {playKithCopy('poweredByKith')}
      </InlineRef>
    </Text>
  )
  // The Mediator may hide the section; the Game stays run on Kith.town (Jrvs, Dec 16).
  const control = mediator && side.off !== true && (
    <KithHide gameId={gameId} hidden={false} onSide={setSide} />
  )
  return table !== null ? (
    <>
      <KithSection gameId={gameId} table={table} onAnswered={setSide} />
      {powered}
      {control}
    </>
  ) : (
    <SlabSection as="h2" id="kith-heading" title={playKithCopy('kith')} panel bodyStyle={HUB_BODY}>
      {side.why !== undefined && <Text variant="note">{whyNot(side, mediator)}</Text>}
      {side.off === true && <Text variant="note">{playKithCopy('offKith')}</Text>}
      {control}
      {powered}
    </SlabSection>
  )
}

/**
 * The Mediator's one Kith.town control: hide the section from the Game's page,
 * for everyone, or show it again. Nothing is lost either way: the Game stays
 * run on Kith.town, which keeps its schedule and recaps.
 */
function KithHide({
  gameId,
  hidden,
  onSide
}: {
  gameId: string
  hidden: boolean
  onSide: (side: Side) => void
}) {
  const write = useGamesCall('kith.hide', { gameId } as never)
  const send = useCallback(
    async () => onSide((await write({ gameId, hidden: !hidden } as never)) as Side),
    [write, gameId, hidden, onSide]
  )
  const { canWrite } = useSync()
  const save = useServerAction(send, { failure: playKithCopy('hideDidNotLand') })
  return (
    // Its own box, so the button keeps its words' width in the panel's column.
    <div>
      <Button size="compact" disabled={save.pending || !canWrite} onClick={() => void save.run()}>
        {playKithCopy(hidden ? 'show' : 'hide')}
      </Button>
      <FieldError>{save.error}</FieldError>
    </div>
  )
}

/** Clear of what sticks to the window's top. */
const IN_VIEW = { scrollMarginBlock: '6rem' } satisfies CSSProperties

/** Brings a message into view as it is drawn: a reader scrolled to the answer buttons is past it. */
const intoView = (message: HTMLElement | null) => message?.scrollIntoView({ block: 'nearest' })

/** The kit's Kith section for this Game's table; an answer goes to Kith.town through the Game. */
function KithSection({
  gameId,
  table,
  onAnswered
}: {
  gameId: string
  table: NonNullable<Side['table']>
  onAnswered: (side: Side) => void
}) {
  useEffect(() => {
    void define()
  }, [])
  const write = useGamesCall('kith.answer', { gameId } as never)
  const send = useCallback(
    async (args: Parameters<typeof write>[0]) => {
      const side = (await write(args)) as Side
      onAnswered(side)
      return side
    },
    [write, onAnswered]
  )
  const { canWrite } = useSync()
  const answer = useServerAction(send, { failure: playKithCopy('answerDidNotLand') })
  const next = table.next
  // A pick dropped while one is saving, or while offline: drawn again, so the card shows the saved answer.
  const [, redraw] = useState(0)
  const onStAnswer = useCallback(
    (event: CustomEvent<CampaignCardAnswerDetail>) => {
      if (next === null || answer.pending || !canWrite) {
        redraw(n => n + 1)
        return
      }
      void answer.run({ sessionId: next.sessionId, intent: event.detail.answer })
    },
    [next, answer, canWrite]
  )
  return (
    <section aria-labelledby="kith-heading">
      <h2 id="kith-heading" className="su-sr-only">
        {playKithCopy('kith')}
      </h2>
      {/* Over the card: under it, a long recap would put this off the screen from the buttons. */}
      {answer.error && (
        <div ref={intoView} style={IN_VIEW}>
          <FieldError>{answer.error}</FieldError>
        </div>
      )}
      <CampaignCard variant="member" campaign={memberCampaign(table)} onStAnswer={onStAnswer} />
    </section>
  )
}
