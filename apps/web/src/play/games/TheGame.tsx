/**
 * TheGame — "The Game", the sidebar of a Game's own page
 * (docs/architecture/play.md §3): its people, each a small social card (R50):
 * a player's character over their name, or "No character yet", and the GM's
 * name beside their role. For the Mediator, the Game's GM, one button,
 * **Invite** (`InviteButton`); everything rarer waits in the ⋯ menu on the
 * section's head (settings, a new link, Hand over, Delete) and in each
 * player's own (Remove).
 *
 * A Game has a GM and players, nothing between (Jrvs, Dec 16): its creator is
 * its Mediator (`games.create`), and Hand over (`games.setMediator`,
 * `requireMediator`) appoints the member they choose, then stands them down,
 * behind a confirm with focus on Cancel, which says what goes across and what
 * stays: a Mediator's notes are their own and never pass with the role
 * (ADR-067 §4).
 *
 * Game settings (describe), Remove and Leave are `GameSettings`'s
 * dialogs (ADR-067 §3), opened from here, and so is the Discord channel
 * (`PlayChannelDialog`): optional, so it waits in the Mediator's menu and asks
 * nothing on the page. Archive is not here: what archiving a Game should mean
 * is the owner's decision.
 */

import { mayBindChannel } from 'game-domain/games/discord'
import { pilotCallsign, pilotLabelOf } from 'game-domain/pilotLabel'
import type { CSSProperties } from 'react'
import { useId, useState } from 'react'
import { ConfirmDialog } from '../../components/app'
import {
  capsLabel,
  Field,
  HeaderMenu,
  Select,
  SlabSection,
  Stat,
  toast,
  tokens
} from '../../components/index'
import { cn } from '../../lib/cn'
import { failureMessage } from '../../lib/connection/useServerAction'
import { playGamesCopy } from '../../messages/play-games'
import { useGameListing } from '../../replica/gameListing'
import { useGamesCall, useGamesQuery } from '../../replica/roomCalls'
import { useSync } from '../../replica/syncContext'
import { CREWMATE, useTableRead } from '../../replica/useTable'
import { postsToLabel } from '../channels.model'
import { PlayChannelDialog } from '../PlayChannel'
import { standingDownOnPurpose } from '../tableNotices.model'
import { useChannelBinding } from '../useChannelBinding'
import { InviteButton, NewLinkDialog } from './CopyInviteLink'
import { GameSettingsDialog, LeaveGameDialog } from './GameSettings'
import { HUB_BODY } from './hubStyles.model'
import { heldByMember } from './leaving.model'
import { memberName } from './seatRows.model'

/** A pilot's body as far as naming one goes. */
type Named = { callsign?: unknown; name?: unknown }

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

const { space } = tokens

/** The members' small cards, one a line. */
const LINES = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[8],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

/** The Mediator's menu for a player: Remove. */
function RemoveMenu({ name, onSelect }: { name: string; onSelect: (() => void) | undefined }) {
  return (
    <HeaderMenu
      variant="overflow"
      trigger={null}
      label={playGamesCopy('moreFor', { name })}
      sections={[
        [{ id: 'remove', label: playGamesCopy('removeFromGame'), tone: 'danger', onSelect }]
      ]}
    />
  )
}

/** A member as an entity: their Discord name, in Discord's colour. */
export function TheGame({
  gameId,
  viewerId,
  mediates,
  game,
  onDelete,
  onLeft
}: {
  gameId: string
  /** The Game's name, and its description for its settings. */
  game: {
    name: string
    description?: string | null
    /** The pilots and mechs a template Game came with: they stay when their holder goes. */
    templateUnitIds?: readonly string[] | undefined
  }
  /** After the viewer has left the Game. */
  onLeft: () => void
  viewerId: string | null
  /** The viewer is this Game's Mediator: Hand over, settings and Delete are theirs. */
  mediates: boolean
  onDelete: () => void
}) {
  const id = useId()
  const members = useTableRead('games.members', { gameId })
  // On Kith.town, and in this Campaign once they first sign in here.
  const waiting = useGamesQuery('games.waiting', { gameId })
  // Who plays whom: each member's pilots, a relation chip on their Mini (C11).
  const listing = useGameListing(gameId)
  const pilotsOf = (userId: string) =>
    (listing?.pilots ?? [])
      .filter(p => p.ownerId === userId && pilotLabelOf(p.body as Named) !== null)
      // By callsign, as Party names them (r7 C2, LG7-02).
      .map(p => ({ id: p._id, name: pilotCallsign(p.body as Named) }))
  /** "Pumpkin · Wrench", or null for none. */
  const pilotNames = (userId: string) =>
    pilotsOf(userId)
      .map(pilot => pilot.name)
      .join(' · ') || null
  /** Until the crew is read a player is their name alone: nobody is said to have no character. */
  const characterFirst = (m: { mediator: boolean }) => !m.mediator && listing !== undefined
  const setMediator = useGamesCall('games.setMediator')
  const { canWrite } = useSync()
  const [handing, setHanding] = useState(false)
  const [chosen, setChosen] = useState<string>('')
  const [settings, setSettings] = useState(false)
  const [renewing, setRenewing] = useState(false)
  // Where its dice rolls post (MD-20); undefined while unknown, when it is not offered.
  const channel = useChannelBinding(gameId)
  const [channelOpen, setChannelOpen] = useState(false)
  // A dropped connection shuts its dialog for good: it never comes back over something else.
  if (channel === undefined && channelOpen) setChannelOpen(false)
  // Who is going: the viewer (Leave) or a member the Mediator removes.
  const [going, setGoing] = useState<{
    userId: string
    name: string
    waiting?: true
  } | null>(null)

  const name = (m: { userId: string; displayName: string; unnamed?: true }) =>
    memberName(m, viewerId)
  /** "Sam (Pumpkin)": a member and the Pilots they play. */
  const whoWithPilots = (m: { userId: string; displayName: string }) => {
    const pilots = pilotsOf(m.userId).map(pilot => pilot.name)
    return pilots.length === 0
      ? m.displayName
      : playGamesCopy('nameAndPilots', { name: m.displayName, pilots: pilots.join(', ') })
  }
  const candidates = members?.filter(m => !m.mediator) ?? []
  return (
    <SlabSection
      as="h2"
      bodyStyle={HUB_BODY}
      panel
      id="the-game-heading"
      title={playGamesCopy('theGame')}
      actions={
        mediates ? (
          <>
            <InviteButton gameId={gameId} gameName={game.name} />
            <HeaderMenu
              variant="overflow"
              size="compact"
              trigger={null}
              label={playGamesCopy('moreForTheGame')}
              sections={[
                [
                  {
                    id: 'settings',
                    label: playGamesCopy('gameSettingsMenu'),
                    onSelect: canWrite ? () => setSettings(true) : undefined
                  },
                  ...(channel === undefined
                    ? []
                    : [
                        {
                          id: 'channel',
                          label: playGamesCopy('discordChannelMenu'),
                          hint:
                            channel === null
                              ? playGamesCopy('channelIsOptional')
                              : postsToLabel(channel),
                          onSelect: () => setChannelOpen(true)
                        }
                      ])
                ],
                [
                  {
                    id: 'new-link',
                    label: playGamesCopy('newLinkMenu'),
                    onSelect: canWrite ? () => setRenewing(true) : undefined
                  },
                  {
                    id: 'hand-over',
                    label: playGamesCopy('handOverMenu'),
                    // Why it rests: there is nobody else at the table to take it.
                    hint:
                      members !== undefined && candidates.length === 0
                        ? playGamesCopy('nobodyToHandOverTo')
                        : undefined,
                    onSelect:
                      canWrite && candidates.length > 0
                        ? () => {
                            setChosen(candidates[0]?.userId ?? '')
                            setHanding(true)
                          }
                        : undefined
                  }
                ],
                [
                  {
                    id: 'delete',
                    label: playGamesCopy('deleteThisGame'),
                    tone: 'danger',
                    onSelect: canWrite ? onDelete : undefined
                  }
                ]
              ]}
            />
          </>
        ) : (
          <HeaderMenu
            variant="overflow"
            size="compact"
            trigger={null}
            label={playGamesCopy('moreForTheGame')}
            sections={[
              [
                {
                  id: 'leave',
                  label: playGamesCopy('leaveThisGame'),
                  tone: 'danger',
                  onSelect:
                    canWrite && viewerId !== null
                      ? () => setGoing({ userId: viewerId, name: playGamesCopy('you') })
                      : undefined
                }
              ]
            ]}
          />
        )
      }
    >
      {/* The table's people as rows — the
          name, what they run, and the pilot they hold — not painted Minis. */}
      <ul aria-label={playGamesCopy('members')} data-names-whole="" style={LINES}>
        {members?.map(m => (
          <li key={m.userId} className="su-game-member">
            {/* A player is under their character, or under that they have none yet. */}
            <span className="su-game-member__name">
              {characterFirst(m) ? (pilotNames(m.userId) ?? playGamesCopy('noPilotYet')) : name(m)}
            </span>
            <span className="su-game-member__marks">
              {m.mediator && <Stat label={playGamesCopy('mediator')} size="mini" />}
              {mediates && !m.mediator && (
                <RemoveMenu
                  name={m.displayName}
                  // The person and their Pilot, so the right friend goes (r7 C2, LG7-20).
                  onSelect={
                    canWrite
                      ? () => setGoing({ userId: m.userId, name: whoWithPilots(m) })
                      : undefined
                  }
                />
              )}
            </span>
            {characterFirst(m) && <span className="su-game-member__player">{name(m)}</span>}
            {m.mediator && pilotNames(m.userId) !== null && (
              <span className={cn('su-game-member__pilots', CAPS)}>{pilotNames(m.userId)}</span>
            )}
          </li>
        ))}
        {waiting?.map(player => (
          <li key={player.person} className="su-game-member">
            <span className="su-game-member__name">{playGamesCopy('noPilotYet')}</span>
            <span className="su-game-member__marks">
              {mediates && (
                <RemoveMenu
                  name={player.name}
                  onSelect={
                    canWrite
                      ? () => setGoing({ userId: player.person, name: player.name, waiting: true })
                      : undefined
                  }
                />
              )}
            </span>
            <span className="su-game-member__player">{player.name}</span>
            <span className={cn('su-game-member__pilots', CAPS)}>{playGamesCopy('notInYet')}</span>
          </li>
        ))}
      </ul>
      <NewLinkDialog gameId={gameId} open={renewing} onOpenChange={setRenewing} />
      {mediates && channel !== undefined && (
        <PlayChannelDialog
          open={channelOpen}
          onClose={() => setChannelOpen(false)}
          gameId={gameId}
          gameName={game.name}
          binding={channel}
          mayBind={mayBindChannel({ mediator: mediates })}
        />
      )}
      <GameSettingsDialog
        key={String(settings)}
        gameId={gameId}
        description={game.description ?? null}
        open={settings}
        onOpenChange={setSettings}
      />
      <LeaveGameDialog
        gameId={gameId}
        gameName={game.name}
        member={going}
        self={going !== null && going.userId === viewerId}
        held={
          going === null ? undefined : heldByMember(listing, game.templateUnitIds, going.userId)
        }
        onClose={() => setGoing(null)}
        onLeft={onLeft}
      />
      <ConfirmDialog
        open={handing}
        onOpenChange={setHanding}
        tone="caution"
        title={playGamesCopy('handTheTableOver')}
        body={
          <>
            <span>
              {playGamesCopy('theMediatorRunsTheTable')}
              {playGamesCopy('whoeverMediatesNowStandsDown')}
            </span>
            {/* What moves with the role and what never does (r2 B3). */}
            <span>{playGamesCopy('handOverGoes')}</span>
            <span>{playGamesCopy('handOverStays')}</span>
            <Field label={playGamesCopy('whoMediates')} htmlFor={`${id}-who`}>
              <Select id={`${id}-who`} value={chosen} onChange={e => setChosen(e.target.value)}>
                {candidates.map(m => (
                  <option key={m.userId} value={m.userId}>
                    {name(m)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        }
        confirmLabel={playGamesCopy('handOver')}
        describeError={err => failureMessage(err, playGamesCopy('tableHandOverFailed'))}
        onConfirm={async () => {
          if (chosen === '') return
          // Standing down by this hand over is the viewer's own doing: no notice of it.
          const undo = standingDownOnPurpose(gameId)
          try {
            // Appointing is the hand over: the room stands every other Mediator down.
            await setMediator({ gameId, userId: chosen, mediator: true })
          } catch (err) {
            undo()
            throw err
          }
          // It landed, said back to whoever did it (r3 A4).
          const to = candidates.find(m => m.userId === chosen)
          toast.success(
            playGamesCopy('handedOverTo', {
              name: to === undefined ? CREWMATE : to.displayName,
              game: game.name
            })
          )
        }}
      />
    </SlabSection>
  )
}
