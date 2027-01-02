/**
 * GameOverview — a Game page's first tab (play.md §3): what is going on. A
 * player with no pilot here is asked for one first, with one button. Then what
 * the Game is and when it next meets, an ended session's recap, and how many players
 * have a pilot. Who they are is the Party tab's, never repeated here. A player
 * is asked once how they want to hear about sessions, and the rolls made here
 * close the page.
 */

import type { SessionAfter } from 'kithtown/kith/ui/react/after-session'
import { AfterSession } from 'kithtown/kith/ui/react/after-session'
import { NextStep } from 'kithtown/kith/ui/react/next-step'
import type { CSSProperties } from 'react'
import { Button, SlabSection, Stat, Text, TitledBox, tokens } from '../../components/index'
import { useConfirm } from '../../components/shared/useConfirm'
import { useMyPerson } from '../../lib/auth/session'
import { useHydrateEntities, useOwnUnits } from '../../lib/entities'
import { formatDay, todayDay } from '../../lib/formatDate'
import { newInGameHref } from '../../lib/wizard/fromGame'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import type { GameCallResult } from '../../replica/roomCalls'
import { useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useTableRead } from '../../replica/useTable'
import { AddFromTrainingBay } from './AddFromTrainingBay'
import { bringChoices } from './addFromTrainingBay.model'
import { GameHearing } from './GameHearing'
import { GameRolls } from './GameRolls'
import { gameTabPath } from './gameTabs.model'
import { LastSession } from './LastSession'
import { playersReady, readyWords } from './seatRows.model'
import { useAlone } from './useAlone'
import { useInviteUrl } from './useInviteUrl'
import { useNextSession } from './useNextSession'
import { useSurvivors } from './useSurvivors'

type Game = NonNullable<GameCallResult<'games.get'>>

const ABOUT = {
  alignItems: 'flex-start',
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[12],
  maxWidth: '65ch'
} satisfies CSSProperties

const WAYS_IN = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8]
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
 * brought from the Builder, and with neither they make one. In a Campaign that
 * follows another, the pilots they still have there come first.
 */
function BringAPilot({ game, follows }: { game: Game; follows: string | undefined }) {
  const gameId = game._id
  const viewerId = useMyPerson()
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  useHydrateEntities(['pilot', 'mech', 'softLink'])
  const own = useOwnUnits('pilot')
  const before = useSurvivors(follows)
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
          <div style={WAYS_IN}>
            {before.length > 0 ? (
              <AddFromTrainingBay
                gameId={gameId}
                gameName={game.name}
                crawler={false}
                confirm={confirm}
                before={before}
              />
            ) : free ? (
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

/**
 * How many players have a pilot, who is still to come, and the way to who they are. With nobody
 * in it but its Mediator, the invite link to send (the kit's `<st-next-step>`), or why there is none.
 */
function PartyReady({ gameId }: { gameId: string }) {
  const members = useTableRead('games.members', { gameId })
  const listing = useGameListing(gameId)
  const alone = useAlone(gameId, members)
  // Joined on Kith.town, and not signed in here yet.
  const toCome = useGamesQuery('games.waiting', { gameId })
  const invite = useInviteUrl(alone ? gameId : null)
  const live = useSync().status === 'live'
  if (members === undefined || listing === undefined) return null
  if (live && alone === undefined) return null
  const { withPilot, players, waiting } = playersReady(listing, members)
  if (alone && live && invite === undefined) return null
  if (alone && invite && 'url' in invite) return <NextStep invite={invite.url} />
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
        <Text>
          {invite && 'why' in invite
            ? invite.why
            : toCome?.length
              ? playGamesCopy('stillToCome', { names: toCome.map(p => p.name).join(', ') })
              : playGamesCopy('nobodyHasJoined')}
        </Text>
      ) : (
        <Text>
          <strong>{readyWords(withPilot, players)}</strong>
          {waiting.length > 0 && (
            <> {playGamesCopy('stillToCome', { names: waiting.join(', ') })}</>
          )}
        </Text>
      )}
    </SlabSection>
  )
}

export function GameOverview({
  game,
  kithDay,
  after,
  asksHearing,
  follows
}: {
  game: Game
  kithDay: string | undefined
  /** The last session as Kith.town has it, and what is left to do about it. */
  after: SessionAfter | null
  /** A player's, on Kith.town. */
  asksHearing: boolean
  /** The concluded Campaign this one follows, if the viewer was in it. */
  follows: string | undefined
}) {
  const gameId = game._id
  const plans = useNextSession(game, kithDay)
  const today = todayDay()
  const dated = game.sessionDays?.some(day => day >= today) === true
  return (
    <>
      <BringAPilot game={game} follows={follows} />
      <AboutGame game={game} kithDay={kithDay} />
      {/* A next session that stands above it already is not said twice. */}
      {after && <AfterSession session={dated ? { ...after, next: null } : after} />}
      {/* An ended session's recap stands until the next one starts (r6 C1). */}
      <LastSession gameId={gameId} place="lead" plans={plans} />
      <PartyReady gameId={gameId} />
      {asksHearing && <GameHearing gameId={gameId} />}
      {/* The table's record: nothing until the Game has been played. */}
      <LastSession gameId={gameId} place="after" />
      <GameRolls key={gameId} gameId={gameId} />
    </>
  )
}
