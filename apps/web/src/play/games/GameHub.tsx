/**
 * GameHub — a Game's own page, `/campaigns/$gameId` (ADR-052 §5), in the
 * split view every sheet and campaign page wears (`SplitPage`; Jrvs, Dec 23).
 *
 *  - **The header**: the Game's name on Play's colour and the page's tabs
 *    (`GameTabs`).
 *  - **The side half**, the same on every tab: who runs it
 *    (`GameFacts`), then The Game (`TheGame`), the table's people, with
 *    the Mediator's Invite and their menu. On a phone it follows the page.
 *  - **The page**, one tab of it. Overview (`GameOverview`): what is going on. Party (`GameRoster`): a plate for each
 *    pilot with its seat (its HP, its mech), then the mechs and the crawler,
 *    each linking out to its sheet in Build (ADR-052 §3). Prep (`GamePrep`),
 *    the Mediator's alone. Wiki (`GameWiki`). Safety. Kith.town: everything of Kith.town's
 *    (`GameKith`, ADR-070), and nothing of it anywhere else on the page.
 *
 * Moving between Games is the hub's, and joining one is an invite link
 * (`InviteScreen`), so nothing here is about choosing a table. Nothing here
 * picks a container either: a unit's Game is the unit's (ADR-052 §3).
 *
 * Connected only: `GamePage` mounts this only when the mode is Connected, so
 * every hook below has a provider.
 */

import { useRouter } from '@tanstack/react-router'
import { PRODUCT } from 'game-domain/product'
import type { WikiView } from 'kithtown/kith/core'
import { useEffect, useState } from 'react'
import { SideGhosts, SplitPage } from '../../components/app'
import { Button, Skeleton, Stack, Text } from '../../components/index'
import { Together } from '../../components/shared/Together'
import { readLastGame, writeLastGame } from '../../lib/accountHint'
import { useMyPerson } from '../../lib/auth/session'
import { areaTitle } from '../../lib/pageTitle'
import { localStore } from '../../lib/safeLocalStorage'
import { useTabTitle } from '../../lib/useTabTitle'
import { playGamesCopy } from '../../messages/play-games'
import { routesCopy } from '../../messages/routes'
import { useAwaited } from '../../replica/awaited'
import type { GameCallResult } from '../../replica/roomCalls'
import { useGamesQuery } from '../../replica/roomCalls'
import { DeleteGameDialog } from './DeleteGameDialog'
import { FormerNotes } from './FormerNotes'
import { GameDowntime, StartDowntime } from './GameDowntime'
import { GameFacts } from './GameHead'
import { GameHearing } from './GameHearing'
import { GameKith } from './GameKith'
import { GameOverview } from './GameOverview'
import { GameRoster } from './GameRoster'
import { GameSafety } from './GameSafety'
import { GameTabs } from './GameTabs'
import { GameTitle } from './GameTitle'
import { GameWiki } from './GameWiki'
import type { GameTab } from './gameTabs.model'
import { tabLabel } from './gameTabs.model'
import { HUB_MAIN } from './hubStyles.model'
import { OnKith } from './NotOnKith'
import { GamePrep } from './prep/GamePrep'
import { TheGame } from './TheGame'
import type { KithSide } from './useKithSide'
import { useKithSide } from './useKithSide'
import { kithDayOf } from './useNextSession'
import { useOverviewHas } from './useOverviewHas'

type Game = NonNullable<GameCallResult<'games.get'>>

type GameHubProps = {
  gameId: string
  /** The open tab (`?tab=`); Overview by default. */
  tab?: GameTab
  /** What the Wiki tab has open. */
  wiki?: WikiView | undefined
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
  return <Skeleton shape="rows" label={playGamesCopy('thisGame')} />
}

/** The side half's boxes: the table's people, and the reader's own old notes. */
function GameSide({ game, onDelete }: { game: Game; onDelete: () => void }) {
  const gameId = game._id
  // Probed rather than required: component tests render the page without a
  // RouterProvider, and `AppLink` degrades the same way.
  const router = useRouter({ warn: false })
  const viewerId = useMyPerson()
  return (
    <>
      <TheGame
        gameId={gameId}
        viewerId={viewerId}
        mediates={game.mediator}
        game={game}
        onDelete={onDelete}
        onLeft={() => {
          if (router) void router.navigate({ to: '/campaigns' })
        }}
      />
      {/* A former Mediator's own notes, read-only; nothing for anyone who wrote none. */}
      {!game.tableRunner && <FormerNotes gameId={gameId} />}
    </>
  )
}

/** The open tab's sections. */
function GameSections({
  game,
  tab,
  wiki,
  kith,
  kithDay,
  overview
}: {
  game: Game
  tab: GameTab
  wiki: WikiView | undefined
  kithDay: string | undefined
  /** The page has an Overview tab. */
  overview: boolean
  kith: readonly [KithSide | null | undefined, (side: KithSide | null | undefined) => void]
}) {
  const gameId = game._id
  const [side, setSide] = kith
  // Kith.town keeps how each player hears; its GM hears there.
  const asksHearing = side?.campaignId != null && !game.mediator
  const onKith = { side, gameId, mediator: game.mediator, onLinked: setSide }
  return (
    <div style={HUB_MAIN}>
      {/* A tab opened later waits for its own reads, beside a side half that stands. */}
      <Together key={tab}>
        {tab === 'overview' && (
          <GameOverview
            game={game}
            kithDay={kithDay}
            after={side?.table?.after ?? null}
            asksHearing={asksHearing}
            follows={side?.follows}
          />
        )}
        {tab === 'party' && (
          <>
            <GameDowntime gameId={gameId} mediator={game.tableRunner} />
            <GameRoster
              gameId={gameId}
              gameName={game.name}
              pregens={game.mediator ? game.templateUnitIds : undefined}
            />
            {game.tableRunner && <StartDowntime gameId={gameId} />}
            {/* With no Overview to ask it on. */}
            {!overview && asksHearing && <GameHearing gameId={gameId} />}
          </>
        )}
        {tab === 'prep' && <GamePrep gameId={gameId} hasWiki={side?.campaignId != null} />}
        {tab === 'wiki' && (
          <OnKith {...onKith} label={tabLabel(tab)}>
            <GameWiki gameId={gameId} view={wiki} />
          </OnKith>
        )}
        {tab === 'safety' && (
          <OnKith {...onKith} label={tabLabel(tab)}>
            <GameSafety gameId={gameId} mediator={game.mediator} />
          </OnKith>
        )}
        {tab === 'kith' && <GameKith gameId={gameId} mediator={game.mediator} kith={kith} />}
      </Together>
    </div>
  )
}

export function GameHub({ gameId, tab: asked = 'overview', wiki }: GameHubProps) {
  // `games.get` rather than listMine-and-find: it distinguishes "still
  // loading" from "not a member" without fetching every table you are in.
  const game = useGamesQuery('games.get', { gameId: gameId })
  const router = useRouter({ warn: false })
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // Read on every tab, shown on its own: a seated player's Kith seat is kept wherever they land.
  const kith = useKithSide(game ? gameId : null, game?.name)
  // The one next session this page names, on Overview and in the recap.
  const kithDay = kithDayOf(kith[0])
  // The home's welcome-back strip names the Game last opened (`accountHint`).
  const gameName = game?.name
  const mediates = game?.mediator
  useEffect(() => {
    if (gameName)
      writeLastGame(
        {
          id: gameId,
          name: gameName,
          ...(mediates === undefined ? {} : { mediator: mediates })
        },
        localStore()
      )
  }, [gameId, gameName, mediates])
  // Until it answers, what the Games' list or this browser says of it, so the
  // page's top is drawn whole at once: its name and its tabs.
  const listed = useGamesQuery('games.listMine', {})?.find(g => g._id === gameId)
  const [last] = useState(() => readLastGame(localStore()))
  const known = game ?? listed ?? (last?.id === gameId ? last : undefined)
  const shown = game === null ? undefined : known
  const overviewHas = useOverviewHas(gameId, game, kith[0])
  // Prep is its Mediator's, and Overview shows only with something in it: a link to either lands on the first tab there is.
  const without: GameTab[] = [
    ...(shown?.mediator === true ? [] : (['prep'] as const)),
    ...(overviewHas === false ? (['overview'] as const) : [])
  ]
  const tab = !without.includes(asked) ? asked : overviewHas === false ? 'party' : 'overview'
  useTabTitle(
    game
      ? areaTitle(
          PRODUCT.play,
          `${game.name} · ${tab === 'overview' ? routesCopy('game') : tabLabel(tab)}`
        )
      : null
  )
  const name = game === null ? playGamesCopy('notYourCampaign') : (shown?.name ?? 'Campaign')

  return (
    <SplitPage
      tone="play"
      titleId="game-band-heading"
      name={name}
      // The Mediator's Rename stands in the title: the heading is the name alone (LG8-22).
      title={shown?.mediator ? <GameTitle gameId={gameId} name={name} editable /> : undefined}
      sideLabel={playGamesCopy('theGame')}
      facts={game !== null && <GameFacts gameId={gameId} mediator={shown?.mediator} />}
      side={
        game !== null && (
          // Its own wait starts once the Game is in: a new one, by the key.
          <Together key={game ? 'in' : 'unread'} ghosts="side" waiting={game === undefined}>
            {game ? (
              <GameSide game={game} onDelete={() => setConfirmingDelete(true)} />
            ) : (
              <SideGhosts />
            )}
          </Together>
        )
      }
      // Drawn before the sections they switch answer.
      tabs={
        shown && (
          <GameTabs
            gameId={gameId}
            tab={tab}
            kith={kith[0]}
            without={without}
            held={overviewHas === undefined}
          />
        )
      }
    >
      <Together>
        {game === undefined || (game && tab === 'overview' && overviewHas === undefined) ? (
          <GameUnread />
        ) : game === null ? (
          <NotInGame />
        ) : (
          <GameSections
            game={game}
            tab={tab}
            wiki={wiki}
            kith={kith}
            kithDay={kithDay}
            overview={overviewHas !== false}
          />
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
