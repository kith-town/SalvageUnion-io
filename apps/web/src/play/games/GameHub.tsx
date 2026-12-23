/**
 * GameHub — a Game's own page in Play, `/campaigns/$gameId` (ADR-052 §5), in the
 * split view every sheet and campaign page wears (`SplitPage`; Jrvs, Dec 23).
 *
 *  - **The header**: the Game's name on Play's colour, the page's tabs
 *    (`GameTabs`) and the ways into the Cockpit (`GameDoors`): the Mediator's
 *    **Mediate**, or **Play** (`LaunchPlay`), which asks which pilot.
 *  - **The side half**, the same on every tab: who runs it and how its session
 *    stands (`GameFacts`), then The Game (`TheGame`), the table's people, with
 *    the Mediator's Hand over, which the server refuses anyone else
 *    (`requireMediator`), and the Mediator's Invite link. On a phone those two
 *    follow the page.
 *  - **The page**, one tab of it. Overview: an ended session's recap, the
 *    proposals awaiting an answer, then the Crew (`GameRoster`): one list, the
 *    crawler first, each pilot's seat (its HP, its mech) on its row; it links
 *    out to Build for anything about building (ADR-052 §3: Play only plays).
 *    Crew: that list alone. Table: the Mediator's prep (`MediatorPrep`) and the
 *    proposals both ways. Safety. Kith.town: everything of Kith.town's
 *    (`GameKith`, ADR-070), and nothing of it anywhere else on the page.
 *    Downtime runs in the Cockpit, not here.
 *
 * Moving between Games is Play's, and joining one is an invite link
 * (`InviteScreen`), so nothing here is about choosing a table. Nothing here
 * picks a container either: a unit's Game is the unit's (ADR-052 §3).
 *
 * Connected only: `GamePage` mounts this only when the mode is Connected, so
 * every hook below has a provider.
 */

import { useRouter } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import { useEffect, useState } from 'react'
import { SplitPage } from '../../components/app'
import { Button, Pending, SlabSection, Stack, Text } from '../../components/index'
import { Together } from '../../components/shared/Together'
import { readLastGame, writeLastGame } from '../../lib/accountHint'
import { areaTitle } from '../../lib/pageTitle'
import { localStore } from '../../lib/safeLocalStorage'
import { useTabTitle } from '../../lib/useTabTitle'
import { playGamesCopy } from '../../messages/play-games'
import { routesCopy } from '../../messages/routes'
import { useAwaited } from '../../replica/awaited'
import type { GameCallResult } from '../../replica/roomCalls'
import { useGamesQuery, useViewerId } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useGameSession } from '../useGameSession'
import { sceneConditionNames, useScene } from '../useScene'
import { InviteLink } from './CopyInviteLink'
import { DeleteGameDialog } from './DeleteGameDialog'
import { FormerNotes } from './FormerNotes'
import { GameDoors, GameFacts } from './GameHead'
import { GameKith } from './GameKith'
import { GameRoster } from './GameRoster'
import { GameSafety } from './GameSafety'
import { GameTabs } from './GameTabs'
import { GameTitle } from './GameTitle'
import type { GameTab } from './gameTabs.model'
import { HUB_BODY, HUB_MAIN } from './hubStyles.model'
import { LastSession } from './LastSession'
import { LaunchPlay } from './LaunchPlay'
import { MediatorPrep } from './MediatorPrep'
import { ProposalInbox } from './ProposalInbox'
import { ProposalsSent } from './ProposalsSent'
import { TheGame } from './TheGame'
import type { KithSide } from './useKithSide'
import { useKithSide } from './useKithSide'
import { kithDayOf, useNextSession } from './useNextSession'

type Game = NonNullable<GameCallResult<'games.get'>>

type GameHubProps = {
  gameId: string
  /** The open tab (`?tab=`); Overview by default. */
  tab?: GameTab
}

/** Play's hub, where your Games are listed. */
const PLAY_HUB = '/campaigns/'

/**
 * A Game the viewer is not in: they left, it ended, or an old link points at
 * it. `games.get` answers `null` for all of them alike, deliberately — a
 * non-member must not be able to tell an existing Game from a deleted one.
 * The header says it, then one line of body text and the way back to Play.
 */
function NotInGame() {
  return (
    <Stack gap={16}>
      <Text variant="body" style={{ maxWidth: '65ch' }}>
        {playGamesCopy('youAreNotInThis')}
      </Text>
      <div>
        <Button href={PLAY_HUB} back variant="ghost" size="compact">
          {playGamesCopy('play')}
        </Button>
      </div>
    </Stack>
  )
}

/** The page's place until the Game answers, which holds what follows it. */
function GameUnread() {
  useAwaited(true)
  return <Pending label={playGamesCopy('thisGame')} />
}

/** The side half's boxes: the table's people, the invite, and the reader's own old notes. */
function GameSide({
  game,
  kithDay,
  onDelete
}: {
  game: Game
  kithDay: string | undefined
  onDelete: () => void
}) {
  const gameId = game._id
  // Probed rather than required: component tests render the page without a
  // RouterProvider, and `AppLink` degrades the same way.
  const router = useRouter({ warn: false })
  const viewerId = useViewerId()
  // A link reset with a member's removal is read again by the box that shows it.
  const [linkResets, setLinkResets] = useState(0)
  return (
    <>
      <TheGame
        gameId={gameId}
        viewerId={viewerId}
        mediates={game.mediator}
        game={game}
        kithDay={kithDay}
        onDelete={onDelete}
        onLinkReset={() => setLinkResets(n => n + 1)}
        onLeft={() => {
          if (router) void router.navigate({ to: '/campaigns' })
        }}
      />
      {/* The invite URL is the Mediator's, the Game's GM (ADR-030 §3); the server
          refuses `invites.link` to anyone else. */}
      {game.mediator && (
        <SlabSection
          as="h2"
          id="invite-link-heading"
          title={playGamesCopy('inviteLink')}
          panel
          bodyStyle={HUB_BODY}
        >
          <InviteLink key={linkResets} gameId={gameId} />
        </SlabSection>
      )}
      {/* A former Mediator's own notes, read-only; nothing for anyone who wrote none. */}
      {!game.tableRunner && <FormerNotes gameId={gameId} />}
    </>
  )
}

/** The open tab's sections. */
function GameSections({
  game,
  tab,
  kith,
  kithDay
}: {
  game: Game
  tab: GameTab
  kithDay: string | undefined
  kith: readonly [KithSide | null | undefined, (side: KithSide | null | undefined) => void]
}) {
  const gameId = game._id
  const plans = useNextSession(game, kithDay)
  const crew = (
    <GameRoster
      gameId={gameId}
      gameName={game.name}
      pregens={game.mediator ? game.templateUnitIds : undefined}
    />
  )
  return (
    <div style={HUB_MAIN}>
      {/* A tab opened later waits for its own reads, beside a side half that stands. */}
      <Together key={tab}>
        {tab === 'overview' && (
          <>
            {/* An ended session's recap leads the page until the next one starts (r6 C1). */}
            <LastSession gameId={gameId} place="lead" plans={plans} />
            {/* Renders nothing until the Mediator has asked something. */}
            <ProposalInbox gameId={gameId} />
            {/* The crew manifest: what the table is made of. */}
            {crew}
            {/* The table's record, outside Play: nothing until the Game has been played. */}
            <LastSession gameId={gameId} place="after" />
          </>
        )}
        {tab === 'crew' && crew}
        {tab === 'table' && (
          <>
            {/* The table runner's door to this Game's Prep (ADR-067 §3); a
              player is told what lands here. */}
            {game.tableRunner ? (
              <MediatorPrep gameId={gameId} />
            ) : (
              <Text>{playGamesCopy('tableForPlayers')}</Text>
            )}
            <ProposalInbox
              gameId={gameId}
              // A Mediator reads the same of the ones they sent, below.
              empty={game.mediator ? null : <Text>{playGamesCopy('noProposalsWaiting')}</Text>}
            />
            {/* `ops.sent` is the Mediator's alone (`requireMediator`). */}
            {game.mediator && <ProposalsSent gameId={gameId} />}
          </>
        )}
        {tab === 'safety' && <GameSafety gameId={gameId} mediator={game.mediator} />}
        {tab === 'kith' && <GameKith gameId={gameId} mediator={game.mediator} kith={kith} />}
      </Together>
    </div>
  )
}

export function GameHub({ gameId, tab: asked = 'overview' }: GameHubProps) {
  // `games.get` rather than listMine-and-find: it distinguishes "still
  // loading" from "not a member" without fetching every table you are in.
  const game = useGamesQuery('games.get', { gameId: gameId })
  // Offline, nobody can say a session is still live.
  const heard = useGameSession(gameId)
  const session = useSync().status === 'offline' ? undefined : heard
  const scene = useScene(gameId)
  const router = useRouter({ warn: false })
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Read on every tab, shown on its own: a seated player's Kith seat is kept wherever they land.
  const kith = useKithSide(game ? gameId : null)
  // The one next session this page names, in the side box and in the recap.
  const kithDay = kithDayOf(kith[0])
  useTabTitle(game ? areaTitle(PRODUCT.play, `${game.name} · ${routesCopy('game')}`) : null)
  // The home's welcome-back strip names the Game last opened (`accountHint`).
  const gameName = game?.name
  const mediates = game?.mediator
  const kithHidden = kith[0] ? kith[0].hidden === true : undefined
  useEffect(() => {
    if (gameName)
      writeLastGame(
        {
          id: gameId,
          name: gameName,
          ...(mediates === undefined ? {} : { mediator: mediates }),
          ...(kithHidden === undefined ? {} : { kithHidden })
        },
        localStore()
      )
  }, [gameId, gameName, mediates, kithHidden])
  // Until it answers, what the Games' list or this browser says of it, so the
  // page's top is drawn whole at once: its name, its doors and its tabs.
  const listed = useGamesQuery('games.listMine', {})?.find(g => g._id === gameId)
  const [last] = useState(() => readLastGame(localStore()))
  const known = game ?? listed ?? (last?.id === gameId ? last : undefined)
  const shown = game === null ? undefined : known
  // Hidden by the Mediator, a player has no Kith.town tab; the Mediator's says so.
  // Until it is read, or unread, it is as it last stood here.
  const noKith =
    (kithHidden ?? (last?.id === gameId && last.kithHidden === true)) && shown?.mediator !== true
  const tab = asked === 'kith' && noKith ? 'overview' : asked
  const name = game === null ? playGamesCopy('notYourCampaign') : (shown?.name ?? 'Campaign')

  return (
    <SplitPage
      tone="play"
      titleId="game-band-heading"
      name={name}
      // The Mediator's Rename stands in the title: the heading is the name alone (LG8-22).
      title={shown?.mediator ? <GameTitle gameId={gameId} name={name} editable /> : undefined}
      sideLabel={playGamesCopy('theGame')}
      facts={
        game !== null && (
          <GameFacts
            gameId={gameId}
            mediator={shown?.mediator}
            session={session}
            scene={sceneConditionNames(scene.conditions)}
          />
        )
      }
      side={
        game && (
          <Together>
            <GameSide game={game} kithDay={kithDay} onDelete={() => setConfirmingDelete(true)} />
          </Together>
        )
      }
      // Drawn before the sections they switch answer.
      tabs={shown && <GameTabs gameId={gameId} tab={tab} kith={kith[0]} noKith={noKith} />}
      acts={
        shown && (
          <GameDoors
            gameId={gameId}
            mediator={shown.mediator}
            session={session}
            play={
              <LaunchPlay
                gameId={gameId}
                gameName={shown.name}
                onlyWithPilots={shown.mediator === true}
                live={session?.live === true}
                // A player's door is Play; the Mediator's is Mediate.
                door={shown.mediator === false}
              />
            }
          />
        )
      }
    >
      <Together>
        {game === undefined ? (
          <GameUnread />
        ) : game === null ? (
          <NotInGame />
        ) : (
          <GameSections game={game} tab={tab} kith={kith} kithDay={kithDay} />
        )}
      </Together>
      <DeleteGameDialog
        game={confirmingDelete && game ? game : null}
        onClose={() => setConfirmingDelete(false)}
        // Back to your Games BEFORE `games.get` resolves to `null`, which would
        // otherwise show "You are not in this game" — true, and read as an
        // error by someone who just deleted it.
        onDeleted={() => {
          if (router) void router.navigate({ to: '/campaigns' })
          else window.location.assign(PLAY_HUB)
        }}
      />
    </SplitPage>
  )
}
