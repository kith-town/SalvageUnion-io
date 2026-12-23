/**
 * YourPilots — the Games hub's "Your pilots" strip: every pilot of yours, in a
 * Game or not, each with its Play door, so the header's Play always has
 * something to play. Play runs a pilot solo or at a table (ADR-066); a Game is
 * needed for neither this strip nor the door.
 *
 * A line a pilot, by callsign (`pilotLabel`), then under it their Class, the
 * mech they fly and the Game they are in: a box in the hub's side half. Nothing here makes or keeps a unit (ADR-052
 * §3): each name opens its sheet in Build, and bare, the strip says Play works
 * solo and offers the way to build one.
 */

import { cockpitPath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import { Fragment } from 'react'
import { PlayDoor, ShelfLink } from '../build/shelves/ShelfLedger'
import type { LinkedUnit } from '../components/index'
import { Button, InlineRef, Pending } from '../components/index'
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

export function YourPilots({
  games,
  besideCampaigns
}: {
  games: readonly ShelfGame[] | undefined
  /** Your Campaigns are the open tab: a live session's one Join is on its card there. */
  besideCampaigns: boolean
}) {
  const loaded = useHydrateEntities(READS)
  const { canWrite } = useSync()
  const pilots = useOwnUnits('pilot')
  const mechs = useOwnUnits('mech')
  const softLinks = useSoftLinkList()
  const mechNames = new Map(mechs.map(m => [m.id, m.name]))

  return (
    <section id="play-pilots" aria-label={playCopy('yourPilots')} className="su-side-box">
      <h2 className="su-side-box__title">{playCopy('yourPilots')}</h2>
      {pilots.length > 0 ? (
        <ul className="su-side-rows">
          {pilots.map(p => (
            <li key={p.id}>
              <span>
                <span className="su-side-rows__name">
                  <InlineRef href={`/pilots/${p.id}`}>{pilotLabel(p)}</InlineRef>
                </span>
                {/* What they are and fly, and the Game they are in. */}
                <PilotLine
                  fact={pilotFact(p)}
                  mech={crewLinked({ kind: 'pilot', id: p.id, softLinks, names: mechNames })}
                  game={gameRelation(p, games ? [...games] : undefined)}
                />
              </span>
              {/* While its Game's session is live, the Game's own card has the one Join (r6 C4). */}
              <PlayDoor
                href={cockpitPath(p.id)}
                name={pilotLabel(p)}
                gameId={p.gameId ?? null}
                yields={besideCampaigns}
              />
            </li>
          ))}
        </ul>
      ) : loaded ? (
        <p className="su-side-box__line">
          {playCopy('noPilotsPlayWorksSolo')}{' '}
          <InlineRef href="/starter">{playCopy('openTheStarterSet')}</InlineRef>
        </p>
      ) : (
        <Pending as="span" label={playCopy('yourPilots')} />
      )}
      {canWrite && (
        <Button href="/pilots/new" variant="default" size="compact">
          {playCopy('newPilot')}
        </Button>
      )}
    </section>
  )
}
