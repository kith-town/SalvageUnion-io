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
 */

import type { CampaignCardAnswerDetail } from 'kithtown/kith/ui/react/campaign-card'
import { CampaignCard, memberCampaign } from 'kithtown/kith/ui/react/campaign-card'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FieldError } from '../../components/app'
import { Skeleton, SlabSection, Text } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playKithCopy } from '../../messages/play-kith'
import { useAwaited } from '../../replica/awaited'
import { useGamesCall } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useSettled } from '../useSettled'
import { HUB_BODY } from './hubStyles.model'
import { NotOnKith } from './NotOnKith'
import { notOnKith } from './notOnKith.model'
import type { KithSide as Side } from './useKithSide'

/** Loads the kit's element; a failed load (a stale deploy) leaves the wrapper's plain host. */
function define(): Promise<unknown> {
  return import('kithtown/kith/ui/campaign-card').catch(() => undefined)
}

/** Why the section has no campaign to show. */
function whyNot(side: Side, mediator: boolean): string {
  if (side.why === 'away') return playKithCopy('kithAway')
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
        <Skeleton shape="rows" label={playKithCopy('kith')} />
      </SlabSection>
    )
  const { table } = side
  if (table !== null) return <KithSection gameId={gameId} table={table} onAnswered={setSide} />
  if (notOnKith(side)) return <NotOnKith gameId={gameId} mediator={mediator} onLinked={setSide} />
  return (
    <SlabSection as="h2" id="kith-heading" title={playKithCopy('kith')} panel bodyStyle={HUB_BODY}>
      <Text variant="note">{whyNot(side, mediator)}</Text>
    </SlabSection>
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
  // Shown as picked while it saves. One picked meanwhile is sent after it, the last pick alone.
  const [picked, setPicked] = useState<CampaignCardAnswerDetail['answer'] | null>(null)
  const saving = useRef(false)
  const waiting = useRef<Parameters<typeof send>[0] | null>(null)
  // A pick dropped while offline: drawn again, so the card shows the saved answer.
  const [, redraw] = useState(0)
  const { run } = answer
  const onStAnswer = useCallback(
    async (event: CustomEvent<CampaignCardAnswerDetail>) => {
      if (next === null || !canWrite) {
        redraw(n => n + 1)
        return
      }
      const intent = event.detail.answer
      waiting.current = { sessionId: next.sessionId, intent }
      setPicked(intent)
      if (saving.current) return
      saving.current = true
      while (waiting.current) {
        const pick = waiting.current
        waiting.current = null
        await run(pick)
      }
      saving.current = false
      setPicked(null)
    },
    [next, run, canWrite]
  )
  const campaign = memberCampaign(table)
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
      <CampaignCard
        variant="member"
        campaign={picked ? { ...campaign, answer: picked } : campaign}
        onStAnswer={onStAnswer}
      />
    </section>
  )
}
