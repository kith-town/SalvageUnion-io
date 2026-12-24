/**
 * The head of a Game's own page (ADR-052 §5), on Play's colour: who runs it,
 * under its name (`GameFacts`), and the Mediator's way into its Prep at the
 * header's far end (`GameDoors`). Its crew are links to their sheets in Build
 * (`GameRoster`).
 */

import { Facts } from '../../components/app'
import { Button } from '../../components/index'
import { playGamesCopy } from '../../messages/play-games'
import { useTableRead } from '../../replica/useTable'
import { gamePrepPath } from './prep/gamePrep.model'

/** A fact's line while its answer is on the way: the line is there, so nothing under it moves. */
const COMING = '\u00a0'

export function GameFacts({
  gameId,
  mediator
}: {
  gameId: string
  /** The viewer mediates this Game; undefined until it is known. */
  mediator: boolean | undefined
}) {
  const members = useTableRead('games.members', { gameId })
  const runs = members?.find(member => member.mediator)?.displayName
  return (
    <Facts
      className="su-split-who"
      itemClassName="su-split-who__fact"
      facts={[
        {
          key: 'mediator',
          label: playGamesCopy('mediator'),
          value: mediator
            ? playGamesCopy('you')
            : (runs ?? (members === undefined ? COMING : playGamesCopy('nobodyYet')))
        }
      ]}
    />
  )
}

export function GameDoors({ gameId }: { gameId: string }) {
  return (
    <Button href={gamePrepPath(gameId)} variant="ink" size="compact">
      {playGamesCopy('prep')}
    </Button>
  )
}
