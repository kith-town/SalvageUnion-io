/**
 * The head of a Game's own page (ADR-052 §5), on Play's colour: who runs it,
 * under its name (`GameFacts`). Its crew are links to their sheets in Build
 * (`GameRoster`).
 */

import { Facts } from '../../components/app'
import { playGamesCopy } from '../../messages/play-games'
import { useTableRead } from '../../replica/useTable'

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
