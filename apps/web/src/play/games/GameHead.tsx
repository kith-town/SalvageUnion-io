/**
 * The head of a Game's own page (ADR-052 §5), on Play's colour: who runs it
 * and how its session stands, under its name (`GameFacts`), and the ways into
 * the Cockpit at the header's far end (`GameDoors`).
 *
 * Every member gets a way into the Cockpit. The Mediator's is **Mediate**,
 * opening Play's Mediator screen (play.md §10), with Prep beside it; a pilot's
 * is `LaunchPlay`, which asks which pilot to play, beside Mediate when the
 * Mediator plays one too. One is filled, and it stands last.
 *
 * The group session (`useGameSession`, play.md §10): Mediate is the Mediator's
 * one door whether or not one is live (ruleset §3.13); what starts one is said
 * under its fact: running an encounter, giving the turn or telling the table on
 * Mediate (r6 C3, r7 C12). While it is live the doors also hold **End group
 * session**, and the page names the Scene condition the table plays under, so
 * one left on is never unseen (r4 A11).
 */

import { mediatePath } from 'game-domain/entityKinds'
import type { ReactNode } from 'react'
import { Facts } from '../../components/app'
import { Button } from '../../components/index'
import { playGamesCopy } from '../../messages/play-games'
import { useSync } from '../../replica/syncContext'
import { useTableRead } from '../../replica/useTable'
import { PLAY_STARTS_SESSION } from '../../rooms/game/session'
import { SessionControl } from '../SessionControl'
import type { GameSession } from '../useGameSession'
import { gamePrepPath } from './prep/gamePrep.model'

/** A fact's line while its answer is on the way: the line is there, so nothing under it moves. */
const COMING = '\u00a0'

const stateId = (gameId: string) => `${gameId}-session-state`

export function GameFacts({
  gameId,
  mediator,
  session,
  scene = ''
}: {
  gameId: string
  /** The viewer mediates this Game; undefined until it is known. */
  mediator: boolean | undefined
  /** The Game's group session (`useGameSession`); null while it loads. */
  session?: GameSession | null | undefined
  /** The Scene conditions that are on, by name; empty with none. */
  scene?: string
}) {
  const members = useTableRead('games.members', { gameId })
  const offline = useSync().status === 'offline'
  const live = session?.live === true
  const runs = members?.find(member => member.mediator)?.displayName
  return (
    <Facts
      className="su-split-who"
      itemClassName="su-split-who__fact"
      facts={[
        {
          key: 'mediator',
          label: playGamesCopy('mediator'),
          value: mediator
            ? playGamesCopy('you')
            : (runs ?? (members === undefined ? COMING : playGamesCopy('nobodyYet')))
        },
        !offline && {
          key: 'session',
          label: playGamesCopy('groupSession'),
          value: (
            <>
              {session == null
                ? COMING
                : live
                  ? playGamesCopy('sessionIsLive')
                  : playGamesCopy('sessionNotStarted')}
              {/* Only the Mediator can start one, and no button here says how. */}
              {mediator && !live && PLAY_STARTS_SESSION === 'auto' && (
                <span id={stateId(gameId)} className="su-split-who__hint">
                  {playGamesCopy('sessionStartsWithPlay')}
                </span>
              )}
            </>
          )
        },
        // Only while the table plays: left on after it, it is stale (r6 C2).
        live && scene !== '' && { key: 'scene', label: playGamesCopy('scene'), value: scene }
      ]}
    />
  )
}

export function GameDoors({
  gameId,
  mediator = false,
  session,
  play
}: {
  gameId: string
  mediator?: boolean | undefined
  session?: GameSession | null | undefined
  /** Play's own door (`LaunchPlay`). */
  play: ReactNode
}) {
  const live = session?.live === true
  return (
    <>
      {/* Ending tells the whole table, so it asks first (`SessionControl`). */}
      {mediator && live && <SessionControl session={session ?? null} />}
      {/* Before the rest, so its coming late moves none of them. */}
      {play}
      {/* The Game's Prep (ADR-067 §3): any other control on a pink band is ink (R44). */}
      {mediator && (
        <Button href={gamePrepPath(gameId)} variant="ink" size="compact">
          {playGamesCopy('prep')}
        </Button>
      )}
      {/* The table's first act on Mediate starts the session (r6 C3), so there is no Start here. */}
      {mediator && (
        <Button
          href={mediatePath(gameId)}
          variant="primary"
          size="compact"
          aria-describedby={live ? undefined : stateId(gameId)}
        >
          {playGamesCopy('mediate')}
        </Button>
      )}
    </>
  )
}
