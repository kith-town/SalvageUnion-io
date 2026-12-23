import type { ReactNode } from 'react'
import { RosterSkeleton } from '../../components/app'
import { Together } from '../../components/shared/Together'
import { useGameListing } from '../../replica/gameListing'
import { ReadAwaited } from '../../replica/ReadAwaited'
import { useSync } from '../../replica/syncContext'

/** Holds the shelves until this Game's units are in. */
function GameAwaited({ gameId }: { gameId: string }) {
  useGameListing(gameId)
  return null
}

type ShelvesTogetherProps = {
  /** This browser's own copy has been read. */
  ready: boolean
  /** Your Games, whose rooms bring their units; left out where no unit is shown. */
  games?: readonly { _id: string }[] | undefined
  sharing: readonly unknown[] | undefined
  /** What stands here until `ready`: a table's rows, or nothing in the side half. */
  skeleton?: ReactNode
  children: ReactNode
}

/**
 * The shelves, shown at once (`Together`): a Game's units come with its room,
 * their Game's name with your Games' list, and who can see each pattern with
 * your account's room. Each half of the page has its own, waiting on the same.
 */
export function ShelvesTogether({
  ready,
  games,
  sharing,
  skeleton = <RosterSkeleton />,
  children
}: ShelvesTogetherProps) {
  const live = useSync().status === 'live'
  return (
    <Together waiting={!ready || (live && sharing === undefined)}>
      {live && <ReadAwaited read="games.listMine" />}
      {games?.map(game => (
        <GameAwaited key={game._id} gameId={game._id} />
      ))}
      {ready ? children : skeleton}
    </Together>
  )
}
