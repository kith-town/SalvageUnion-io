import type { CSSProperties, ReactNode } from 'react'
import { FeedLine, FeedList } from '../../components/app'
import { Button, SlabSection, tokens } from '../../components/index'
import { useServerAction } from '../../lib/connection/useServerAction'
import { playGamesCopy } from '../../messages/play-games'
import { useSync } from '../../replica/syncContext'
import { useTableAct, useTableRead } from '../../replica/useTable'
import { acceptedUndo, proposalChange } from '../proposalAnswer.model'
import { HUB_BODY } from './hubStyles.model'

/**
 * The player's side of propose-and-confirm (ADR-030 §4), on a Game's own page.
 *
 * The Mediator has said what they think should change, and why when they gave
 * a reason; this is where the player decides, against the value they
 * are already looking at on their own sheet.
 *
 * **Decline is a peer of Accept, not a dismissal.** Declining is a recorded
 * answer, so it gets equal weight; hiding it behind an X would imply the only
 * real option is to accept.
 *
 * Nothing here can be auto-applied. There is no server mutation that would let
 * it be, and no timer that would make waiting cost the player anything.
 */

const { space, themed, weight } = tokens

const HEAD = { display: 'block', fontWeight: weight.bold } satisfies CSSProperties

const REASON = { display: 'block', color: themed.wkMuted } satisfies CSSProperties

const ACTIONS = { display: 'flex', gap: space[6] } satisfies CSSProperties

export function ProposalInbox({
  gameId,
  empty = null
}: {
  gameId: string
  /** What stands here while nothing waits for an answer: nothing, unless the page says. */
  empty?: ReactNode
}) {
  const pending = useTableRead('ops.pending', { gameId })
  const apply = useTableAct('ops.accept', gameId)
  const decline = useTableAct('ops.decline', gameId)
  const { canWrite } = useSync()
  const reply = useServerAction((send: () => Promise<unknown>) => send(), {
    failure: playGamesCopy('answerDidNotLand'),
    toastId: 'proposal-answer'
  })

  if (pending === undefined) return null
  if (pending.length === 0) return empty

  const answer = (send: () => Promise<unknown>) => void reply.run(send)

  return (
    <SlabSection
      as="h2"
      bodyStyle={HUB_BODY}
      id="proposal-inbox-heading"
      title={playGamesCopy('awaitingYourAnswer')}
    >
      <FeedList label={playGamesCopy('proposalsAwaitingYourAnswer')}>
        {pending.map(p => {
          const what = `${p.targetName ?? p.entityType} · ${proposalChange(p)}`
          return (
            <FeedLine
              key={p._id}
              end={
                <span style={ACTIONS}>
                  <Button
                    variant="primary"
                    size="compact"
                    disabled={!canWrite}
                    aria-label={playGamesCopy('accept2', { what })}
                    onClick={() =>
                      void reply
                        .run(() => apply({ opId: p._id }))
                        .then(result => {
                          if (result.ok) acceptedUndo(p)
                        })
                    }
                  >
                    {playGamesCopy('accept')}
                  </Button>
                  <Button
                    variant="default"
                    size="compact"
                    disabled={!canWrite}
                    aria-label={playGamesCopy('decline2', { what })}
                    onClick={() => answer(() => decline({ opId: p._id }))}
                  >
                    {playGamesCopy('decline')}
                  </Button>
                </span>
              }
            >
              <span style={HEAD}>{what}</span>
              {p.reason !== null && <span style={REASON}>“{p.reason}”</span>}
              {/* Signed: after a hand over it may be another Mediator's (r5 A11). */}
              {p.byName != null && (
                <span style={REASON}>{playGamesCopy('proposedBy', { name: p.byName })}</span>
              )}
            </FeedLine>
          )
        })}
      </FeedList>
    </SlabSection>
  )
}
