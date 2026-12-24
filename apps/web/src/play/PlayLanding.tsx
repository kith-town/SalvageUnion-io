/**
 * PlayLanding — the Games hub (`/campaigns/`, ADR-066): your Games, and one tap
 * from each into play. Play only plays (ADR-052 §3): nothing here makes or
 * keeps a unit; each unit opens its sheet in Build. A Manage page (ruleset §1.9): paper under the
 * `play` band, on the page measure every hub takes.
 *
 *  - **The side half**: what the hub is, **+ New Game** (`NewGameControl`,
 *    from a name or a template) and **Join with a link** (`JoinGame`), over
 *    the tabs on a phone; then **Your Pilots** (`YourPilots`): every pilot of
 *    yours with its Play door, in a Game or not, so the header's Play always
 *    has something to play; a pilot in no Game plays solo.
 *  - **Your Games** (`games.listMine`), the first tab: a card a Game
 *    (`CampaignCard`), its crew's pictures and the ways into play.
 *  - **The Mediator's Kit**, the second: the NPCs and Encounters of whoever
 *    runs a table.
 *
 * Signed out there is nothing to play, so it is Play's front door
 * (`PlayFrontDoor`): the pitch and its sign-in, what happens at the table,
 * and the Starter Set's crew. The store
 * holds only your own pilots, so every pilot it lists is yours to play.
 * Disconnected, your pilots still list from the store; the Game list, New
 * Game and Join wait for the connection.
 */

import { pilotCallsign } from 'game-domain/pilotLabel'
import { PRODUCT } from 'game-domain/product'
import { MEDIATORS_KIT_ANCHOR } from '../lib/games/gameRoster'
import '../styles/play/play.css'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { assetUrl } from 'salvageunion-reference'
import { NewGameControl } from '../build/games/NewGameControl'
import { FrontDoor } from '../build/roster/FrontDoor'
import { Shelves } from '../build/shelves/Shelves'
import { ShelvesPart } from '../build/shelves/shelvesPart.model'
import { Part, PartTabs, SplitPage, StartHere } from '../components/app'
import type { StartHereStep } from '../components/index'
import { assetSrcSetFor, Button, EmptyState, Pending, Text, tokens } from '../components/index'
import { RoutePending } from '../components/shared/RouteFallbacks'
import { Together } from '../components/shared/Together'
import { Tagline } from '../components/Tagline'
import { useOwnUnits } from '../lib/entities'
import { useHashPart } from '../lib/useHashPart'
import { playCopy } from '../messages/play'
import { playGamesCopy } from '../messages/play-games'
import { useEncounters } from '../replica/collections'
import { CampaignsAwaited } from '../replica/ReadAwaited'
import { useGamesQuery } from '../replica/roomCalls'
import { useSync } from '../replica/syncContext'
import { AwayGames } from './AwayGames'
import type { GameSummary } from './CampaignCard'
import { CampaignCard } from './CampaignCard'
import type { MyChannels } from './channels.model'
import { channelTag } from './channels.model'
import { JoinGame, JoinSignedOut } from './JoinGame'
import { gamePilots } from './play.model'
import { PilotsAwaited, YourPilots } from './YourPilots'

const BODY = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[16]
} satisfies CSSProperties

/**
 * What Play is, for a visitor who has not signed in: the front door's Start
 * Here tiles (`StartHere`), saying what happens at the table. No tile is a
 * link: each opens only once you are signed in.
 */
const AT_THE_TABLE: readonly StartHereStep[] = [
  {
    key: 'pilot',
    title: playCopy('runYourPilot'),
    tone: 'pilot',
    body: playCopy('runYourPilotBody')
  },
  {
    key: 'table',
    title: playCopy('shareOneTable'),
    tone: 'crawler',
    body: playCopy('shareOneTableBody')
  },
  {
    key: 'mediate',
    title: playCopy('mediate'),
    tone: 'ink',
    body: playCopy('mediateBody')
  }
]

/** A tile's art from R2, by its object key. */
function tileArt(key: string, alt: string) {
  const url = assetUrl(key)
  const srcSet = assetSrcSetFor(url)
  return srcSet ? { url, srcSet, alt } : { url, alt }
}

/** Each "At the table" tile's art, in the tiles' order. */
const AT_THE_TABLE_ART = [
  tileArt('classes/scout.webp', playCopy('artScout')),
  tileArt('chassis/mazona.webp', playCopy('artMazona')),
  tileArt('bio-titans/scylla.webp', playCopy('artScylla'))
]

/**
 * Play signed out: its front door (`FrontDoor`), its steps "At the table",
 * with art.
 */
function PlayFrontDoor() {
  const steps = AT_THE_TABLE.map((step, index) => ({ ...step, art: AT_THE_TABLE_ART[index] }))
  return (
    <>
      <JoinSignedOut />
      <FrontDoor
        area="play"
        steps={
          <StartHere
            id="play-at-the-table"
            title={playCopy('atTheTable')}
            steps={steps}
            numbered={false}
            // Where Play's sub-nav lands signed out (`AREA_NAV.play`): sharing a
            // table is how you join one, and Mediate is what the Kit is for.
            anchors={{ table: 'join', mediate: MEDIATORS_KIT_ANCHOR }}
          />
        }
      />
    </>
  )
}

export function PlayLanding() {
  const { status } = useSync()
  // Signed out, the hub is Play's front door, in the home's dress.
  if (status === 'signedOut') return <PlayFrontDoor />
  if (status === 'syncing') return <RoutePending label={playCopy('yourSession')} />
  return <SignedInPlayLanding connected={status === 'live'} />
}

/** One page live and offline, so a dropped line shuts no dialog with a name typed in it. */
function SignedInPlayLanding({ connected }: { connected: boolean }) {
  const games = useGamesQuery('games.listMine', connected ? {} : 'skip')
  const channels = useGamesQuery('channelBindings.mine', connected ? {} : 'skip') as
    | MyChannels
    | undefined
  return <PlayLandingView games={games} channels={channels} connected={connected} />
}

/** The hub's tabs, by the ids the header's links point at (`AREA_NAV.play`). */
const HUB_PARTS = ['play-games', MEDIATORS_KIT_ANCHOR] as const

type PlayLandingViewProps = {
  /** Your Games; undefined while they load, or with no server to ask. */
  games: readonly GameSummary[] | undefined
  /** Where each Game's rolls post; undefined while it loads. */
  channels: MyChannels | undefined
  /** There is a server to ask: an unanswered list is loading, not waiting. */
  connected?: boolean
}

function PlayLandingView({ games, channels, connected = false }: PlayLandingViewProps) {
  // Your own: the replica also holds every crewmate's pilot, for Play (LG-01).
  const pilots = useOwnUnits('pilot')
  // A Mediator's (r8 C8, LG8-19): shown to whoever runs a table, or has something in it.
  const npcs = useOwnUnits('npc')
  const encounters = useEncounters(s => s.encounters)
  const holdsKit = npcs.length > 0 || encounters.length > 0
  const showsKit = connected && (holdsKit || (games ?? []).some(g => g.mediator || g.tableRunner))
  // Once shown it stays through a dropped line, with any dialog open in it.
  const [kitShown, setKitShown] = useState(showsKit)
  if (connected && kitShown !== showsKit) setKitShown(showsKit)
  const open = useHashPart(HUB_PARTS)
  const channelOf = new Map(
    (channels?.games ?? []).map(g => [g.gameId, channelTag(g.binding)] as const)
  )

  return (
    <SplitPage
      tone="play"
      name={PRODUCT.play}
      facts={
        <div className="su-side-boxes">
          <p className="su-split-page__lede">{playCopy('hubLede')}</p>
          <div className="su-side-box">
            <div className="su-side-box__acts">
              <NewGameControl size="full" />
              <JoinGame connected={connected} />
            </div>
          </div>
        </div>
      }
      sideLabel={playCopy('yourPilots')}
      // What the header's Play can always play: your pilots, solo or in a Game.
      side={
        <>
          <Together>
            {/* A pilot's line names its Campaign, so it waits for the list too. */}
            {connected && <CampaignsAwaited />}
            <YourPilots games={games} besideCampaigns={open === 'play-games'} />
          </Together>
          <Tagline />
        </>
      }
      tabs={
        <PartTabs
          label={PRODUCT.play}
          page="/campaigns/"
          open={open}
          tabs={[
            { part: 'play-games', label: playCopy('yourGames'), count: games?.length },
            { part: MEDIATORS_KIT_ANCHOR, label: playCopy('mediatorsKit') }
          ]}
        />
      }
    >
      {boxes => (
        <Together>
          {connected && <CampaignsAwaited />}
          <PilotsAwaited />
          <Part open={open === 'play-games'}>
            <section id="play-games" aria-label={playCopy('yourGames')} style={BODY}>
              {games === undefined || games.length === 0 ? (
                <EmptyState
                  variant="quiet"
                  body={
                    games !== undefined ? (
                      playCopy('noGamesYet')
                    ) : connected ? (
                      <Pending as="span" label={playCopy('yourGames2')} />
                    ) : (
                      playCopy('gamesListOffline')
                    )
                  }
                />
              ) : (
                games.map(game => (
                  <CampaignCard
                    key={game._id}
                    game={game}
                    // The seat's door is told apart by callsign when there are several (`gameDoors`).
                    pilots={gamePilots(pilots, game._id).map(p => ({
                      id: p.id,
                      name: pilotCallsign(p)
                    }))}
                    channel={channelOf.get(game._id) ?? null}
                  />
                ))
              )}
              {connected && <AwayGames />}
            </section>
          </Part>
          <Part open={open === MEDIATORS_KIT_ANCHOR}>
            <section id={MEDIATORS_KIT_ANCHOR} aria-label={playCopy('mediatorsKit')} style={BODY}>
              {kitShown || holdsKit ? (
                // The Kit's two lists, each under its own tab, side by side.
                <div className="su-shelf-ledgers su-mediator-kit">
                  <ShelvesPart.Provider value="kit">
                    <Shelves />
                  </ShelvesPart.Provider>
                </div>
              ) : (
                // A plain player's Kit is its one line (r8 C8).
                <>
                  <Text variant="hint">
                    {playGamesCopy(connected ? 'kitIsTheMediators' : 'kitOffline')}
                  </Text>
                  {connected && (
                    <div>
                      <Button href="/npcs/new" variant="default" size="compact">
                        {playGamesCopy('designAnNpc')}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          </Part>
          {boxes}
        </Together>
      )}
    </SplitPage>
  )
}
