/**
 * CampaignCard — one of your Campaigns on the hub (`/campaigns/`): its name on
 * the band's cut-out opens its page; its chips say how many are here now, the
 * Downtime state, where the campaign is and its channel; under them its crew,
 * a picture each with the Mech they fly, each name opening its sheet; and at
 * its foot your part in it, its crawler and the ways into play (`gameDoors`).
 */

import { gamePath } from 'game-domain/entityKinds'
import { UnitDown } from '../components/entity/UnitDown'
import { Button, InlineRef, Stat, Text, TitledBox } from '../components/index'
import { PilotPortrait } from '../components/shared/PilotFace'
import { useGo } from '../components/shared/useGo'
import { formatAgo, todayDay } from '../lib/formatDate'
import { playCopy } from '../messages/play'
import { useAwaited } from '../replica/awaited'
import { useGameListing } from '../replica/gameListing'
import type { GameCallResult } from '../replica/roomCalls'
import { useGamesQuery, useViewerId } from '../replica/roomCalls'
import { useTableRead } from '../replica/useTable'
import { hereCount } from './crew.model'
import { lastSession } from './games/lastSession.model'
import { sessionPlans } from './games/useNextSession'
import type { GameDoor } from './playHub.model'
import { crewPortraits, gameChips, gameDoors, homeCrawler } from './playHub.model'
import { useGamePresence } from './useGamePresence'
import { useGameSession } from './useGameSession'
import { useSettled } from './useSettled'

export type GameSummary = GameCallResult<'games.listMine'>[number]

/**
 * Where a Game's campaign is (r7 C11, MD7-17): the proposals still open (the
 * viewer's to answer and the ones they sent), when the table last played
 * (`lastSession`) and the next plan (`sessionPlans`; the plan is the table
 * runner's alone).
 */
function useCampaign(game: GameSummary) {
  const gameId = game._id
  const events = useTableRead('changeLog.events', { gameId })
  const waiting = useTableRead('ops.pending', { gameId })
  const sent = useTableRead('ops.sent', { gameId })
  const plan = useGamesQuery('plan.get', game.tableRunner ? { gameId } : 'skip')
  const record = events === undefined ? null : lastSession(events)
  const endedAt = record?.endedAt ?? null
  const plans = sessionPlans(
    plan?.sessions ?? [],
    game.sessionDays ?? [],
    todayDay(),
    endedAt === null ? null : todayDay(new Date(endedAt))
  )
  return {
    read: events !== undefined && waiting !== undefined,
    pending: (waiting?.length ?? 0) + (sent ?? []).filter(p => p.state === 'proposed').length,
    played: endedAt === null ? null : formatAgo(endedAt, Date.now()),
    next: plans.next
  }
}

export function CampaignCard({
  game,
  pilots,
  channel
}: {
  game: GameSummary
  /** Your pilots in it. */
  pilots: readonly { id: string; name: string }[]
  channel: string | null
}) {
  const gameId = game._id
  const downtime = useTableRead('downtime.state', { gameId }) ?? undefined
  const listing = useGameListing(gameId)
  const vitals = useTableRead('crew.vitals', { gameId })
  const presence = useGamePresence(gameId, 'watch')
  const here = hereCount(vitals?.pilots, presence)
  const session = useGameSession(gameId)
  const viewerId = useViewerId()
  const live = session?.live === true
  const campaign = useCampaign(game)
  // Its session, crew and record come from separate reads. Drawn as each
  // answers, the card rearranged itself under the pointer; it waits for them.
  const settled = useSettled(
    session !== null && listing !== undefined && vitals != null && campaign.read
  )
  useAwaited(!settled)
  const chips = settled ? gameChips({ live, here, downtime, channel, ...campaign }) : []
  const doors = settled ? gameDoors(game, pilots, session === null ? null : live) : []
  const crew =
    settled && listing && vitals
      ? crewPortraits(
          { rows: listing.pilots, pilots: vitals.pilots, mechs: vitals.mechs },
          viewerId,
          game.mediator || game.tableRunner
        )
      : []
  const crawler = settled && listing ? homeCrawler(listing) : null
  return (
    <TitledBox
      as="article"
      title={game.name}
      titleAs="h2"
      titleContent={<InlineRef href={gamePath(gameId)}>{game.name}</InlineRef>}
      tone="crawler"
      body="flush"
      chips={chips.map(chip => (
        <Stat key={chip.key} label={chip.label} value={chip.value} size="mini" />
      ))}
    >
      {crew.length > 0 && (
        <ul className="su-campaign-crew">
          {crew.map(pilot => (
            <li key={pilot.id}>
              <PilotPortrait photo={pilot.photo} classRef={pilot.classRef} />
              <span className="su-campaign-crew__plate">
                <span className="su-campaign-crew__name">
                  <InlineRef href={pilot.href}>{pilot.name}</InlineRef>
                </span>
                {pilot.mech && <span>{pilot.mech}</span>}
                <UnitDown readings={pilot.readings} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="su-campaign-foot">
        <Text variant="body" as="p" className="su-campaign-foot__line">
          <strong>
            {game.mediator
              ? playCopy('youAreTheMediator')
              : pilots.length > 0
                ? playCopy('youPlay', { names: pilots.map(p => p.name).join(', ') })
                : playCopy('youHaveNoPilotHere')}
          </strong>
          {crawler && (
            <>
              {' '}
              {playCopy('livesOn')} <InlineRef href={crawler.href}>{crawler.name}</InlineRef>.
            </>
          )}
        </Text>
        {doors.length > 0 && <Doors doors={doors} session={session} />}
      </div>
    </TitledBox>
  )
}

/**
 * The ways into play, the first your role's (rust: Start session or Mediate
 * where you mediate, else your seat's), any other the paper plate beside it.
 */
function Doors({
  doors,
  session
}: {
  doors: readonly GameDoor[]
  session: ReturnType<typeof useGameSession>
}) {
  const go = useGo()
  return (
    <div className="su-campaign-foot__doors">
      {doors.map((door, index) => {
        const look = {
          'aria-label': door.ariaLabel,
          variant: index === 0 ? 'primary' : 'default',
          size: 'compact',
          'data-role-door': ''
        } as const
        return door.start ? (
          // Start the session, then open the Mediator's screen.
          <Button
            key={door.ariaLabel}
            {...look}
            disabled={session === null || !session.canWrite || session.pending}
            onClick={() => {
              void session?.start().then(started => {
                if (started) go(door.href)
              })
            }}
          >
            {door.label}
          </Button>
        ) : (
          <Button key={door.ariaLabel} {...look} href={door.href}>
            {door.label}
          </Button>
        )
      })}
    </div>
  )
}
