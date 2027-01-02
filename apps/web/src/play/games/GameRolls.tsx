/**
 * GameRolls — every roll made in a Game, on its sheets and with the bot's
 * `/su roll`, in the kit's `<st-roll-list>`, the same on every game site
 * (play.md §3).
 */

import type { RollRow } from 'kithtown/ui/react/roll-list'
import { RollList } from 'kithtown/ui/react/roll-list'
import { useMemo } from 'react'
import { SlabSection } from '../../components/index'
import { playGamesCopy } from '../../messages/play-games'
import { playSafetyCopy } from '../../messages/play-safety'
import type { RollLine } from '../../rooms/game/rolls'
import { HUB_BODY } from './hubStyles.model'
import { useGameRolls } from './useGameRolls'

/** What it came to, over the dice behind it; the dice alone where the table isn't known. */
function rowOf({ private: hidden, dice, outcome, ...roll }: RollLine): RollRow {
  const detail = [
    ...(outcome !== '' && dice !== '' ? [playGamesCopy('rolled', { dice })] : []),
    ...(hidden ? [playGamesCopy('rollPrivate')] : [])
  ].join(', ')
  return { ...roll, result: outcome || dice, ...(detail === '' ? {} : { detail }) }
}

export function GameRolls({ gameId }: { gameId: string }) {
  const { held, older, busy } = useGameRolls(gameId)
  const rows = useMemo(() => held?.rolls.map(rowOf), [held])
  if (held === undefined || rows === undefined) return null
  return (
    <SlabSection as="h2" id="rolls-heading" title={playGamesCopy('rolls')} bodyStyle={HUB_BODY}>
      <RollList
        rolls={rows}
        runner={playSafetyCopy('runner')}
        more={held.more}
        busy={busy}
        onStMore={older}
      >
        {playGamesCopy('noRolls')}
      </RollList>
    </SlabSection>
  )
}
