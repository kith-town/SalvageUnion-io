/**
 * GameHub — a Game's own page in Play, `/campaigns/$gameId` (ADR-052 §5).
 *
 * One place per table, in the Manage context (ruleset §1.9): paper under the
 * `play` band, level 0, Slab sections, Compacts that link. It lists a Game the
 * way the Training Bay lists your things and puts everything you can do about the
 * table below the lists (docs/architecture/play.md §16):
 *
 *  0. **The band** (`GameBand`): the Game's name on Play's band, and the ways
 *     into the Cockpit: the Mediator's **Mediate** (after a YOU MEDIATE stamp)
 *     opens Play's Mediator screen (`/campaigns/$gameId/mediate`); **Play**
 *     (`LaunchPlay`) asks which pilot and opens Play for it, for a player and
 *     for a Mediator who also plays one here.
 *  1. A main column of sections. **Every member:** on Overview, the Game's
 *     home, Kith first (`GameKith`, ADR-070), the table on Kith that keeps
 *     its schedule, under only an ended session's recap; then the Crew (`GameRoster`):
 *     one list, the crawler first, each pilot's seat (its HP, its mech) on
 *     its row, the head counting them; it links out to Build for anything
 *     about building (ADR-052 §3: Play only plays). Then the proposals
 *     awaiting their answer. **The Mediator:** Proposals you sent, then
 *     Your prep (`MediatorPrep`): what the Training Bay keeps ready, and the
 *     way there.
 *     Downtime runs in the Cockpit, not here. The Mediator's too: the
 *     Invite link (on show, with copy, share and reset), on Crew, and on
 *     Overview too until somebody has joined. **Every member** again, in
 *     the sidebar: Safety (`GameSafety`: the Stop Sign).
 *  2. A small sidebar: The Game (`TheGame`), the table's people as small
 *     cards, with the Mediator's Hand over, which the server refuses anyone
 *     else (`requireMediator`). On a phone it drops below the main column.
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
import type { CSSProperties } from 'react'
import { createElement, useEffect, useState } from 'react'
import { PageShell } from '../../components/app'
import { Button, Pending, SlabSection, Stack, Text } from '../../components/index'
import { readLastGame, writeLastGame } from '../../lib/accountHint'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { areaTitle } from '../../lib/pageTitle'
import { localStore } from '../../lib/safeLocalStorage'
import { useTabTitle } from '../../lib/useTabTitle'
import { playGamesCopy } from '../../messages/play-games'
import { routesCopy } from '../../messages/routes'
import type { GameCallResult } from '../../replica/roomCalls'
import { useGamesQuery, useViewerId } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { useTableRead } from '../../replica/useTable'
import { useGameSession } from '../useGameSession'
import { sceneConditionNames, useScene } from '../useScene'
import { useSettled } from '../useSettled'
import { useStopSign } from '../useStopSign'
import { InviteLink } from './CopyInviteLink'
import { DeleteGameDialog } from './DeleteGameDialog'
import { FormerNotes } from './FormerNotes'
import { GameBand } from './GameBand'
import { GameKith } from './GameKith'
import { GameRoster } from './GameRoster'
import { GameSafety } from './GameSafety'
import { GameTabs } from './GameTabs'
import type { GameTab } from './gameTabs.model'
import { HUB_BODY, HUB_MAIN, HUB_SIDEBAR } from './hubStyles.model'
import { LastSession } from './LastSession'
import { LaunchPlay } from './LaunchPlay'
import { MediatorPrep } from './MediatorPrep'
import { ProposalInbox } from './ProposalInbox'
import { ProposalsSent } from './ProposalsSent'
import { TheGame } from './TheGame'
import { useKithSide } from './useKithSide'
import { useNextSession } from './useNextSession'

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
 * The band says it, then one line of body text and the way back to Play.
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

const HUB_MAIN_HELD = { ...HUB_MAIN, visibility: 'hidden' } satisfies CSSProperties

/** The page's sections in the main column, and the table's people in a small sidebar. */
function GameSections({ game, tab }: { game: Game; tab: GameTab }) {
  const gameId = game._id
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Probed rather than required: component tests render the page without a
  // RouterProvider, and `AppLink` degrades the same way.
  const router = useRouter({ warn: false })
  const viewerId = useViewerId()
  const sign = useStopSign(gameId)
  const plans = useNextSession(game)
  // Read on every tab, shown on Overview: a seated player's Kith seat is kept wherever they land.
  const kith = useKithSide(gameId)
  // The record leads Overview when there is one: the column shows once that is
  // known, so it never lands on top of a crew already drawn.
  const record = useTableRead('changeLog.events', { gameId })
  // Whether anybody has joined decides if the invite is on Overview: known before it is drawn.
  const members = useTableRead('games.members', { gameId })
  const alone = members !== undefined && members.length < 2
  const settled = useSettled(
    tab === 'table' ||
      ((tab !== 'overview' || record !== undefined) && (!game.mediator || members !== undefined))
  )

  const crew = (
    <GameRoster
      gameId={gameId}
      gameName={game.name}
      pregens={game.mediator ? game.templateUnitIds : undefined}
    />
  )

  // The invite URL is the Mediator's, the Game's GM (ADR-030 §3); the server
  // refuses `invites.link` to anyone else.
  const invite = game.mediator && (
    <SlabSection
      as="h2"
      id="invite-link-heading"
      title={playGamesCopy('inviteLink')}
      panel
      bodyStyle={HUB_BODY}
    >
      <InviteLink gameId={gameId} />
    </SlabSection>
  )

  return (
    <>
      {/* The layout every campaign page in the Kith Framework family shares
          (`st-campaign`): the open tab's sections, and the rail beside them. */}
      {createElement(
        'st-campaign',
        { className: 'su-play-game', 'rail-label': playGamesCopy('theGame') },
        <div key="main" style={settled ? HUB_MAIN : HUB_MAIN_HELD}>
          {tab === 'overview' && (
            <>
              {/* An ended session's recap leads the page until the next one starts (r6 C1). */}
              <LastSession gameId={gameId} place="lead" plans={plans} />
              {/* Then the table on Kith, which keeps its schedule (ADR-070): it
                  leads the Game's home on every Kith.town site (Jrvs, Dec 17). */}
              <GameKith gameId={gameId} mediator={game.mediator} kith={kith} />
              {/* Renders nothing until the Mediator has asked something. */}
              <ProposalInbox gameId={gameId} />
              {/* A new table's first need, until somebody has joined: then it is on Crew. */}
              {alone && invite}
              {/* The crew manifest: what the table is made of. */}
              {crew}
              {/* The table's record, outside Play: nothing until the Game has been played. */}
              <LastSession gameId={gameId} place="after" />
            </>
          )}
          {tab === 'crew' && (
            <>
              {crew}
              {invite}
            </>
          )}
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
        </div>,
        <div key="rail" slot="rail" style={HUB_SIDEBAR}>
          <TheGame
            gameId={gameId}
            viewerId={viewerId}
            mediates={game.mediator}
            game={game}
            onDelete={() => setConfirmingDelete(true)}
            onLeft={() => {
              if (router) void router.navigate({ to: '/campaigns' })
            }}
          />
          {/* A former Mediator's own notes, read-only; nothing for anyone who wrote none. */}
          {!game.tableRunner && <FormerNotes gameId={gameId} />}
          {/* Safety runs last, so the two columns end together. */}
          <GameSafety sign={sign} />
        </div>
      )}

      <DeleteGameDialog
        game={confirmingDelete ? game : null}
        onClose={() => setConfirmingDelete(false)}
        // Back to your Games BEFORE `games.get` resolves to `null`, which would
        // otherwise show "You are not in this game" — true, and read as an
        // error by someone who just deleted it.
        onDeleted={() => {
          if (router) void router.navigate({ to: '/campaigns' })
          else window.location.assign(PLAY_HUB)
        }}
      />
    </>
  )
}

export function GameHub({ gameId, tab = 'overview' }: GameHubProps) {
  useEffect(() => {
    import('kithtown/kith/ui/campaign').catch(() => undefined)
  }, [])
  // `games.get` rather than listMine-and-find: it distinguishes "still
  // loading" from "not a member" without fetching every table you are in.
  const game = useGamesQuery('games.get', { gameId: gameId })
  // Offline, nobody can say a session is still live.
  const heard = useGameSession(gameId)
  const session = useSync().status === 'offline' ? undefined : heard
  const scene = useScene(gameId)
  useTabTitle(game ? areaTitle(PRODUCT.play, `${game.name} · ${routesCopy('game')}`) : null)
  // The home's welcome-back strip names the Game last opened (`accountHint`).
  const gameName = game?.name
  const mediates = game?.mediator
  useEffect(() => {
    if (gameName) writeLastGame({ id: gameId, name: gameName, mediator: mediates }, localStore())
  }, [gameId, gameName, mediates])
  // Until it answers, what the Games' list or this browser says of it, so the
  // page's top is drawn whole at once: its name, its doors and its tabs.
  const listed = useGamesQuery('games.listMine', {})?.find(g => g._id === gameId)
  const [last] = useState(() => readLastGame(localStore()))
  const known = game ?? listed ?? (last?.id === gameId ? last : undefined)
  const shown = game === null ? undefined : known

  return (
    <PageShell
      measure={PAGE_MEASURE}
      stack={false}
      band={
        <GameBand
          gameId={gameId}
          name={game === null ? playGamesCopy('notYourCampaign') : (shown?.name ?? 'Campaign')}
          mediator={shown?.mediator}
          doorsOnRail={shown !== undefined}
          actions={
            shown ? (
              <LaunchPlay
                gameId={gameId}
                gameName={shown.name}
                onlyWithPilots={shown.mediator === true}
                live={session?.live === true}
                // A player's door is Play; the Mediator's is Mediate.
                door={shown.mediator === false}
              />
            ) : undefined
          }
          session={session}
          scene={sceneConditionNames(scene.conditions)}
        />
      }
    >
      {/* On the sections it switches, drawn before they answer. */}
      {shown && <GameTabs gameId={gameId} tab={tab} />}
      {game === undefined ? (
        <Pending label={playGamesCopy('thisGame')} />
      ) : game === null ? (
        <NotInGame />
      ) : (
        <GameSections game={game} tab={tab} />
      )}
    </PageShell>
  )
}
