/**
 * NotOnKith: what the Wiki, Safety and Kith.town tabs of a Game that isn't on
 * Kith.town say, the same on each: one sentence and the way there.
 */

import { KITH_SITE } from 'kithtown/kith/core'
import type { ReactNode } from 'react'
import { Button, Skeleton, Stack, Text } from '../../components/index'
import { playKithCopy } from '../../messages/play-kith'
import { useAwaited } from '../../replica/awaited'
import { useSettled } from '../useSettled'
import { notOnKith } from './notOnKith.model'
import type { KithSide } from './useKithSide'

export function NotOnKith() {
  return (
    <Stack gap={16}>
      <Text variant="body">{playKithCopy('notOnKith')}</Text>
      <div>
        <Button href={`${KITH_SITE}/`} linkAs="a" variant="default" size="compact">
          {playKithCopy('openKith')}
        </Button>
      </div>
    </Stack>
  )
}

/** A tab Kith.town keeps: its own content once the Game is known to be there. */
export function OnKith({
  side,
  label,
  children
}: {
  side: KithSide | null | undefined
  label: string
  children: ReactNode
}) {
  // Kith.town is another site: a slow answer never holds the tab for long.
  const answered = useSettled(side !== undefined)
  useAwaited(!answered)
  if (!answered) return <Skeleton shape="rows" label={label} />
  return side && notOnKith(side) ? <NotOnKith /> : children
}
