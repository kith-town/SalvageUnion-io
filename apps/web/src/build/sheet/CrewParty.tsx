/**
 * CrewParty — the Party page of a pilot's sheet in a Game (`crewParty`): one Mini
 * per crewmate, their pilot by name opening its sheet, each Mech they bring a
 * MECH relation chip opening its own (C11, as `crewPair` draws a pair), and
 * who plays them its head's chip. Read-only in Read and Edit alike: a
 * crewmate's units are theirs.
 *
 * Game only, so the pilot's sheet outside a Game is the same sheet without
 * its tab; it reads the Game's listing and members itself, so it is the same
 * wherever the sheet is opened, and says so until they come.
 */

import { useMemo } from 'react'
import {
  Entity,
  MiniGrid,
  relation,
  Skeleton,
  SlabSection,
  Stat,
  Text
} from '../../components/index'
import { unitRowModel } from '../../lib/units/unitModel'
import { buildSheetCopy } from '../../messages/build-sheet'
import { useGameListing } from '../../replica/gameListing'
import { useViewerId } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useTableRead } from '../../replica/useTable'
import { crewParty } from './crewParty.model'
import { ownersFromListing } from './unitOwners.model'

export function CrewParty({
  gameId,
  pilotId,
  hrefFor
}: {
  gameId: string
  pilotId: string
  hrefFor: (kind: 'pilot' | 'mech', id: string) => string | undefined
}) {
  const listing = useGameListing(gameId)
  const members = useTableRead('games.members', { gameId })
  const viewerId = useViewerId()
  const { status } = useSync()
  const party = useMemo(() => {
    if (!listing) return null
    const ownerOf = members && ownersFromListing(listing, members, viewerId)
    return crewParty({
      pilotId,
      listing,
      hrefFor,
      playerOf: id => ownerOf?.('pilot', id)?.label
    })
  }, [listing, members, viewerId, pilotId, hrefFor])
  if (party === null && status === 'offline')
    return <Text variant="hint">{buildSheetCopy('partyIsOffline')}</Text>
  if (party === null) return <Skeleton shape="rows" label={buildSheetCopy('theParty')} />
  if (party.length === 0) return <Text variant="hint">{buildSheetCopy('partyIsEmpty')}</Text>
  return (
    <SlabSection id="crew-party" title={buildSheetCopy('party')} count={party.length}>
      <MiniGrid label={buildSheetCopy('party')} edit={false}>
        {party.map(member => (
          <li key={member.pilot.id} data-party-member="">
            <Entity
              size="mini"
              context="roster"
              model={unitRowModel({ kind: 'pilot', name: member.pilot.name })}
              {...(member.pilot.href ? { mode: { kind: 'link', href: member.pilot.href } } : {})}
              {...(member.player ? { state: <Stat label={member.player} size="mini" /> } : {})}
              relations={member.mechs.map(mech =>
                relation(`party-mech-${mech.id}`, buildSheetCopy('mech'), mech.name, {
                  href: mech.href
                })
              )}
            />
          </li>
        ))}
      </MiniGrid>
    </SlabSection>
  )
}
