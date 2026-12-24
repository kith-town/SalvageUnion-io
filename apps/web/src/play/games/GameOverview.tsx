/**
 * GameOverview — a Game page's first tab (play.md §3): what is going on. A
 * player with no pilot here is asked for one first, with one button. Then what
 * the Game is and when it next meets, an ended session's recap, the proposals
 * waiting for the reader and the ones a Mediator sent, and how many players
 * have a pilot. Who they are is the Party tab's, never repeated here.
 */

import type { CSSProperties } from 'react'
import { Button, SlabSection, Stat, Text, TitledBox, tokens } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { useHydrateEntities, useOwnUnits } from '../../lib/entities'
import { formatDay, todayDay } from '../../lib/formatDate'
import { newInGameHref } from '../../lib/wizard/fromGame'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import type { GameCallResult } from '../../replica/roomCalls'
import { useViewerId } from '../../replica/roomCalls'
import { useTableRead } from '../../replica/useTable'
import { AddFromTrainingBay } from './AddFromTrainingBay'
import { bringChoices } from './addFromTrainingBay.model'
import { gameTabPath } from './gameTabs.model'
import { LastSession } from './LastSession'
import { ProposalInbox } from './ProposalInbox'
import { ProposalsSent } from './ProposalsSent'
import { playersReady } from './seatRows.model'
import { useNextSession } from './useNextSession'

type Game = NonNullable<GameCallResult<'games.get'>>

const ABOUT = {
  alignItems: 'flex-start',
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  maxWidth: '65ch'
} satisfies CSSProperties

/** What the Game is and when it next meets, for every member (MD2-07). */
function AboutGame({ game, kithDay }: { game: Game; kithDay: string | undefined }) {
  // The next day the table meets, by the viewer's own clock (the room answers from yesterday on).
  const today = todayDay()
  const planned = game.sessionDays?.find(day => day >= today)
  const nextSession = planned && (kithDay ?? planned)
  const described = game.description != null && game.description !== ''
  if (!described && nextSession === undefined) return null
  return (
    <div style={ABOUT}>
      {described && <Text>{game.description}</Text>}
      {nextSession !== undefined && (
        <Stat
          label={playGamesCopy('nextSession')}
          value={formatDay(nextSession)}
          size="mini"
          wrap
        />
      )}
    </div>
  )
}

/**
 * "You're in. Bring a Pilot.", with the one button that gets them there
 * soonest: a free pilot of the Game's is chosen on Party, one of their own is
 * brought from the Builder, and with neither they make one.
 */
function BringAPilot({ game }: { game: Game }) {
  const gameId = game._id
  const viewerId = useViewerId()
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  useHydrateEntities(['pilot', 'mech', 'softLink'])
  const own = useOwnUnits('pilot')
  const { confirm, dialog } = useConfirm()
  const me = members?.find(m => m.userId === viewerId)
  if (me === undefined || me.mediator || listing === undefined) return null
  const hasOne = listing.pilots.some(p => p.ownerId === viewerId)
  const free = listing.pilots.some(p => p.ownerId === null)
  const inBuilder =
    bringChoices({ pilots: own, mechs: [], crawlers: [], softLinks: [], crawler: false }).pilots
      .length > 0
  return (
    <>
      {!hasOne && (
        <TitledBox as="section" title={playGamesCopy('youreIn')} titleAs="h2" tone="pilot">
          <div>
            {free ? (
              <Button href={gameTabPath(gameId, 'party')} variant="primary">
                {playGamesCopy('choosePilot')}
              </Button>
            ) : inBuilder ? (
              <AddFromTrainingBay
                gameId={gameId}
                gameName={game.name}
                crawler={false}
                confirm={confirm}
                variant="primary"
              />
            ) : (
              <Button href={newInGameHref('/pilots/new', gameId)} variant="primary">
                {playGamesCopy('newPilot')}
              </Button>
            )}
          </div>
        </TitledBox>
      )}
      {/* One place whether or not the box shows: a move still landing keeps its confirm. */}
      {dialog}
    </>
  )
}

/** How many players have a pilot, a mark each, and the way to who they are. */
function PartyReady({ gameId }: { gameId: string }) {
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  if (members === undefined || listing === undefined) return null
  const { withPilot, players } = playersReady(listing, members)
  return (
    <SlabSection
      as="h2"
      id="party-ready-heading"
      title={playGamesCopy('party')}
      actions={
        <Button href={gameTabPath(gameId, 'party')} variant="default" size="compact">
          {playGamesCopy('openParty')}
        </Button>
      }
    >
      {players === 0 ? (
        <Text>{playGamesCopy('nobodyHasJoined')}</Text>
      ) : (
        <div className="su-party-ready">
          <span className="su-party-ready__pips" aria-hidden="true">
            {Array.from({ length: players }, (_, at) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: marks alike but for how many are filled
                key={at}
                className="su-party-ready__pip"
                data-filled={at < withPilot ? '' : undefined}
              />
            ))}
          </span>
          <Text>{playGamesCopy('withAPilotMeans', { count: withPilot, players })}</Text>
        </div>
      )}
    </SlabSection>
  )
}

export function GameOverview({ game, kithDay }: { game: Game; kithDay: string | undefined }) {
  const gameId = game._id
  const plans = useNextSession(game, kithDay)
  return (
    <>
      <BringAPilot game={game} />
      <AboutGame game={game} kithDay={kithDay} />
      {/* An ended session's recap stands until the next one starts (r6 C1). */}
      <LastSession gameId={gameId} place="lead" plans={plans} />
      {/* Renders nothing until the Mediator has asked something. */}
      <ProposalInbox gameId={gameId} />
      {/* `ops.sent` is the Mediator's alone (`requireMediator`). */}
      {game.mediator && <ProposalsSent gameId={gameId} />}
      <PartyReady gameId={gameId} />
      {/* The table's record: nothing until the Game has been played. */}
      <LastSession gameId={gameId} place="after" />
    </>
  )
}
