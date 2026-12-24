import { pilotLabel } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import { HeaderMenu } from '../../components/index'
import type { ShelfGame } from '../../lib/shelves/shelfItems'
import { newMechForPilotHref } from '../../lib/wizard/fromGame'
import { buildShelvesCopy } from '../../messages/build-shelves'
import { MakeButton } from './BaySide'

/**
 * + New Mech asks who it is for while a pilot of yours is in a Campaign: built
 * for them it lands in their Campaign, theirs to fly; built here it would stand
 * in the Builder, a move away from them.
 */
export function NewMech({
  label,
  variant,
  off,
  pilots,
  games,
  go
}: {
  label: string
  variant: 'default' | 'primary'
  off: boolean
  pilots: readonly Pilot[]
  games: ShelfGame[] | undefined
  go: (to: string) => void
}) {
  const gamePilots = pilots.filter(p => typeof p.gameId === 'string')
  if (gamePilots.length === 0 || off)
    return (
      <MakeButton href="/mechs/new" off={off} variant={variant}>
        {label}
      </MakeButton>
    )
  return (
    <HeaderMenu
      variant="button"
      size="full"
      trigger={label}
      label={label}
      chevron={false}
      sections={[
        gamePilots.map(p => ({
          id: p.id,
          label: buildShelvesCopy('newMechForPilotInGame', {
            pilot: pilotLabel(p),
            game: games?.find(g => g._id === p.gameId)?.name ?? buildShelvesCopy('aGame')
          }),
          onSelect: () => go(newMechForPilotHref(p.id, p.gameId ?? null))
        })),
        [
          {
            id: 'training-bay',
            label: buildShelvesCopy('newMechForTheTrainingBay'),
            onSelect: () => go('/mechs/new')
          }
        ]
      ]}
    />
  )
}
