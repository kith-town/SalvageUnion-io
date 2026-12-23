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
 * Inside Play nothing here leaves the session: a pilot Play can show opens
 * there (`swapHere`), and everything else is a name.
 */

import { useContext, useMemo } from 'react'
import {
  Entity,
  MiniGrid,
  Pending,
  relation,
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
import { swapHere, useSheetEmbed } from './sheetEmbed.model'
import { SheetOwnsPage } from './sheetTab.model'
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
  const embed = useSheetEmbed()
  const ownsPage = useContext(SheetOwnsPage)
  const inPlay = embed !== null || !ownsPage
  const party = useMemo(() => {
    if (!listing) return null
    const ownerOf = members && ownersFromListing(listing, members, viewerId)
    return crewParty({
      pilotId,
      listing,
      hrefFor: inPlay ? () => undefined : hrefFor,
      playerOf: id => ownerOf?.('pilot', id)?.label
    })
  }, [listing, members, viewerId, pilotId, hrefFor, inPlay])
  const openPilot = ({ id, href }: { id: string; href?: string | undefined }) => {
    const swap = swapHere(embed, 'pilot', id)
    if (swap) return { mode: { kind: 'link' as const, onOpen: swap.onClick } }
    return href ? { mode: { kind: 'link' as const, href } } : {}
  }
  if (party === null && status === 'offline')
    return <Text variant="hint">{buildSheetCopy('partyIsOffline')}</Text>
  if (party === null) return <Pending label={buildSheetCopy('theParty')} />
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
              {...openPilot(member.pilot)}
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
