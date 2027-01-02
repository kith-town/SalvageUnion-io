/**
 * NotOnKith: what the Wiki, Safety and Kith.town tabs of a Game that isn't on
 * Kith.town say, the same on each: one sentence, and for its Mediator the way
 * to link it (`LinkThisGame`).
 */

import type { ReactNode } from 'react'
import { Skeleton, Stack, Text } from '../../components/index'
import { playKithCopy } from '../../messages/play-kith'
import { useAwaited } from '../../replica/awaited'
import { useSettled } from '../useSettled'
import { LinkThisGame } from './LinkThisGame'
import { notOnKith } from './notOnKith.model'
import type { KithSide } from './useKithSide'

type Linkable = {
  gameId: string
  mediator: boolean
  /** Its side once it is linked. */
  onLinked: (side: KithSide) => void
}

export function NotOnKith({ gameId, mediator, onLinked }: Linkable) {
  return (
    <Stack gap={16}>
      <Text variant="body">{playKithCopy(mediator ? 'notOnKith' : 'notOnKithPlayer')}</Text>
      {mediator && (
        <div>
          <LinkThisGame gameId={gameId} onLinked={onLinked} />
        </div>
      )}
    </Stack>
  )
}

/** A tab Kith.town keeps: its own content once the Game is known to be there. */
export function OnKith({
  side,
  label,
  children,
  ...linkable
}: Linkable & {
  side: KithSide | null | undefined
  label: string
  children: ReactNode
}) {
  // Kith.town is another site: a slow answer never holds the tab for long.
  const answered = useSettled(side !== undefined)
  useAwaited(!answered)
  if (!answered) return <Skeleton shape="rows" label={label} />
  return side && notOnKith(side) ? <NotOnKith {...linkable} /> : children
}
