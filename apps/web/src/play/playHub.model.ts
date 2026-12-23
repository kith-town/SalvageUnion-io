/**
 * The Play hub's Your Games (ADR-052 §4) — pure, so `PlayLanding` only lays
 * them out. A Game is a card (`CampaignCard`): its chips say how many are here,
 * the Downtime state and its Discord channel; its body is the crew's pictures;
 * its doors are the ways into play: the group session (Start group session,
 * then Mediate) and Play <pilot>.
 */

import { cockpitPath, mediatePath, sheetPath } from 'game-domain/entityKinds'
import type { Photo } from 'game-domain/schemas/photo'
import { PhotoSchema } from 'game-domain/schemas/photo'
import { pool, VITAL } from '../lib/units/readings'
import type { UnitReading } from '../lib/units/unitModel'
import { playCopy } from '../messages/play'
import { pilotMechs } from './games/crewMechs.model'
import { gamePrepPath } from './games/prep/gamePrep.model'
import { sessionDoor, sessionDoorAs } from './sessionDoor.model'
import type { CrewVitals } from './useGameFeed'

/** A label-first chip on a Game's Compact: `3 here`, `DOWNTIME | Step 4`. */
export type HubChip = { key: string; label: string; value?: string }

/**
 * One of a Game's doors: where it goes and what it is called. A `start` door
 * starts the group session first (the table runner's, before one is live).
 */
export type GameDoor = { label: string; href: string; ariaLabel: string; start?: true }

/**
 * A Game's chips, in order: Session live while a group
 * session runs, how many are here now (only when
 * anyone is), the Downtime state while it runs (its step, 1-based, once it
 * has one), and the Discord channel its rolls post to, once one is bound.
 */
export function gameChips(args: {
  /** A group session is running (`session.state`). */
  live?: boolean
  here: number
  downtime: { running: boolean; stepIndex: number | null } | undefined
  /** The bound channel as `#salvage-run`; null or absent with none. */
  channel?: string | null
  /** Proposals still open: the viewer's to answer and the ones they sent (r7 C11). */
  pending?: number
  /** When the table last played, as it reads (`2 days ago`); null or absent when it never has. */
  played?: string | null
  /** The next plan (`sessionPlans`); null or absent with none. */
  next?: string | null
}): HubChip[] {
  const { live = false, here, downtime, channel, pending = 0, played, next } = args
  return [
    ...(live ? [{ key: 'session', label: playCopy('sessionLive') }] : []),
    ...(here > 0 ? [{ key: 'here', label: `${here} here` }] : []),
    ...(downtime?.running
      ? [
          {
            key: 'downtime',
            label: 'Downtime',
            ...(downtime.stepIndex !== null ? { value: `Step ${downtime.stepIndex + 1}` } : {})
          }
        ]
      : []),
    ...(pending > 0
      ? [
          {
            key: 'pending',
            label: playCopy('proposals'),
            value: playCopy('nPending', { n: pending })
          }
        ]
      : []),
    ...(played ? [{ key: 'played', label: playCopy('lastPlayed'), value: played }] : []),
    ...(next ? [{ key: 'next', label: playCopy('nextPlan'), value: next }] : []),
    ...(channel ? [{ key: 'channel', label: channel }] : [])
  ]
}

/**
 * A Game's doors, in order: the Mediator's first (Start group session until
 * one is live, never while the session is unknown; then Mediate and Prep,
 * always, so looking at the table announces nothing: MD4-13), then one for each pilot of yours in it
 * (Join session while one is live, else Open table: `sessionDoor`; with
 * several pilots each door adds its callsign), so a Mediator
 * who also plays and a player with two pilots reach every one of them. None
 * when you neither mediate nor have a pilot there (its page is where you add one).
 */
export function gameDoors(
  game: { _id: string; name: string; mediator: boolean },
  pilots: readonly { id: string; name: string }[],
  /** A group session is live; null while unknown (loading, or no connection), read as not live but with no Start. */
  live: boolean | null = null
): GameDoor[] {
  // The quiet ways in: neither starts a session.
  const quiet: GameDoor[] = [
    { label: 'Mediate', href: mediatePath(game._id), ariaLabel: `Mediate ${game.name}` },
    {
      label: playCopy('prep'),
      href: gamePrepPath(game._id),
      ariaLabel: playCopy('prepOf', { game: game.name })
    }
  ]
  const runner: GameDoor[] = !game.mediator
    ? []
    : live !== false
      ? quiet
      : [
          {
            // Short on the hub's head, so the Game's name keeps its room (C2b); the
            // accessible name says it in full.
            label: playCopy('startSession'),
            href: mediatePath(game._id),
            ariaLabel: playCopy('startGroupSessionOf', { game: game.name }),
            start: true
          },
          ...quiet
        ]
  return [
    ...runner,
    // The seat's door has the Game's two names, as on its page (glossary §9,
    // r3 H3); two pilots' doors are told apart by callsign.
    ...pilots.map(pilot => ({
      label:
        pilots.length === 1
          ? sessionDoor(live === true)
          : `${sessionDoor(live === true)} · ${pilot.name}`,
      href: cockpitPath(pilot.id),
      ariaLabel: sessionDoorAs(live === true, pilot.name, game.name)
    }))
  ]
}

type CrewPilot = Pick<
  CrewVitals['pilots'][number],
  | '_id'
  | 'linkId'
  | 'appId'
  | 'ownerId'
  | 'name'
  | 'currentHP'
  | 'maxHP'
  | 'currentAP'
  | 'maxAP'
  | 'boarded'
  | 'mechId'
>
type CrewMech = Pick<
  CrewVitals['mechs'][number],
  '_id' | 'linkId' | 'ownerId' | 'name' | 'currentSP' | 'maxSP'
>

/** What a Campaign's card reads: its crew's vitals (`crew.vitals`) and their records (`useGameListing`). */
export type CrewSources = {
  rows: readonly { _id: string; body: unknown }[]
  pilots: readonly CrewPilot[]
  mechs: readonly CrewMech[]
}

const bodyText = (body: unknown, key: string): string | undefined => {
  const value = (body as Record<string, unknown> | null)?.[key]
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** A pilot on a Campaign's card: their picture, and the Mech they fly by name. */
export type CrewPortrait = {
  id: string
  name: string
  href: string
  mech: string | undefined
  photo: Photo | undefined
  classRef: string | undefined
  /** What says they, or the Mech they are aboard, are Down (`UnitDown`). */
  readings: UnitReading[]
}

/**
 * A Campaign's pilots on its card, the viewer's own first. Spares nobody holds
 * (a template's unassigned pregens) are the Mediator's to hand out, so a plain
 * player's card leaves them out (r8 C8, LG8-19). A Mech is listed once, under
 * one Pilot (r8 C5, `pilotMechs`).
 */
export function crewPortraits(
  { rows, pilots, mechs }: CrewSources,
  viewerId: string | null = null,
  /** The viewer runs this table: its unassigned spares are listed. */
  runsTable = true
): CrewPortrait[] {
  const mechOf = new Map(mechs.map(m => [m.linkId ?? m._id, m]))
  const listed = pilotMechs(
    pilots.map(p => ({ id: p._id, ownerId: p.ownerId, boarded: p.boarded, mechId: p.mechId })),
    id => mechOf.get(id)?.ownerId
  )
  const mine = (p: CrewPilot) => viewerId !== null && p.ownerId === viewerId
  return pilots
    .filter(p => runsTable || p.ownerId !== null)
    .toSorted((a, b) => Number(mine(b)) - Number(mine(a)))
    .map(p => {
      const id = p.linkId ?? p.appId ?? p._id
      const body = rows.find(row => row._id === id || row._id === p._id)?.body
      const mech = mechOf.get(listed.get(p._id) ?? '')
      return {
        id: p._id,
        name: p.name,
        href: sheetPath('pilot', id),
        mech: mech?.name,
        photo: PhotoSchema.safeParse((body as { photo?: unknown } | undefined)?.photo).data,
        classRef: bodyText(body, 'classRef'),
        readings: [
          ...pool(VITAL.hp, p.currentHP, p.maxHP),
          ...(p.boarded && mech ? pool(VITAL.sp, mech.currentSP, mech.maxSP) : [])
        ]
      }
    })
}

/** The crawler a Campaign's crew lives on: its primary one, else its first; null with none. */
export function homeCrawler(sources: {
  crawlers: readonly { _id: string; appId: string | null; body: unknown }[]
  primaryCrawlerId: string | null
}): { name: string; href: string } | null {
  const crawler =
    sources.crawlers.find(c => c._id === sources.primaryCrawlerId) ?? sources.crawlers[0]
  if (!crawler) return null
  return {
    name: bodyText(crawler.body, 'name') ?? 'Crawler',
    href: sheetPath('crawler', crawler.appId ?? bodyText(crawler.body, 'id') ?? crawler._id)
  }
}
