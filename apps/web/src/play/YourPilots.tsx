/**
 * YourPilots — the Games hub's "Your pilots" strip: every pilot of yours, in a
 * Game or not, each with its Play door, so the header's Play always has
 * something to play. Play runs a pilot solo or at a table (ADR-066); a Game is
 * needed for neither this strip nor the door.
 *
 * It is the Training Bay's own Ledger (`ShelfLedger`) with a Play door a line:
 * the pilot by callsign (`pilotLabel`), then under it their Class, the mech
 * they fly and the Game they are in: it stands in the hub's side half. Nothing here makes or keeps a unit (ADR-052
 * §3): each name opens its sheet in Build, and bare, the strip says Play works
 * solo and offers the way to build one.
 */

import { cockpitPath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import { Fragment } from 'react'
import { ShelfLedger, ShelfLink } from '../build/shelves/ShelfLedger'
import type { LinkedUnit } from '../components/index'
import { Button, InlineRef, Pending } from '../components/index'
import { PilotFace } from '../components/shared/PilotFace'
import { useHydrateEntities, useOwnUnits, useSoftLinkList } from '../lib/entities'
import type { ShelfGame } from '../lib/shelves/shelfItems'
import { crewLinked, gameRelation, pilotFact } from '../lib/shelves/shelfItems'
import { playCopy } from '../messages/play'
import { useSync } from '../replica/syncContext'

/** What a pilot is, what they fly and the Game they are in, on the line under their name. */
function PilotLine({
  fact,
  mech,
  game
}: {
  fact: string | undefined
  mech: readonly LinkedUnit[]
  game: ReturnType<typeof gameRelation>
}) {
  const parts = [
    ...(fact ? [{ key: 'class', node: fact }] : []),
    ...mech.map(unit => ({
      key: unit.key,
      node: <ShelfLink href={unit.href}>{unit.name}</ShelfLink>
    })),
    ...game.map(({ key, value, href }) => ({
      key,
      node: href ? <ShelfLink href={href}>{value}</ShelfLink> : value
    }))
  ]
  return (
    <span>
      {parts.map(({ key, node }, i) => (
        <Fragment key={key}>
          {i > 0 && ' · '}
          {node}
        </Fragment>
      ))}
    </span>
  )
}

/** What the strip reads of yours. */
const READS = ['pilot', 'mech', 'softLink'] as const

/** The strip's reads, asked again in the page's `Together`: on a phone the page goes on under it. */
export function PilotsAwaited() {
  useHydrateEntities(READS)
  return null
}

export function YourPilots({ games }: { games: readonly ShelfGame[] | undefined }) {
  const loaded = useHydrateEntities(READS)
  const { canWrite } = useSync()
  const pilots = useOwnUnits('pilot')
  const mechs = useOwnUnits('mech')
  const softLinks = useSoftLinkList()
  const mechNames = new Map(mechs.map(m => [m.id, m.name]))

  return (
    <ShelfLedger
      id="play-pilots"
      title={playCopy('yourPilots')}
      tone="pilot"
      columns={[]}
      action={
        canWrite ? (
          <Button href="/pilots/new" variant="default" size="compact">
            {playCopy('newPilot')}
          </Button>
        ) : undefined
      }
      empty={
        loaded ? (
          <>
            {playCopy('noPilotsPlayWorksSolo')}{' '}
            <InlineRef href="/starter">{playCopy('openTheStarterSet')}</InlineRef>
          </>
        ) : (
          <Pending as="span" label={playCopy('yourPilots')} />
        )
      }
      rows={pilots.map(p => ({
        id: p.id,
        name: pilotLabel(p),
        href: `/pilots/${p.id}`,
        face: <PilotFace photo={p.photo} classRef={p.classRef} />,
        cells: [],
        // The side half has no room for columns: what they are and fly stands under their name.
        under: (
          <PilotLine
            fact={pilotFact(p)}
            mech={crewLinked({ kind: 'pilot', id: p.id, softLinks, names: mechNames })}
            game={gameRelation(p, games ? [...games] : undefined)}
          />
        ),
        menu: [],
        play: cockpitPath(p.id),
        playGameId: p.gameId ?? null,
        // While its Game's session is live, the Game's card above has the one Join (r6 C4).
        playYieldsWhileLive: true
      }))}
    />
  )
}
