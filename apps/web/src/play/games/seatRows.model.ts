/**
 * A Game's seats, which its page's Pilots rows carry
 * (docs/architecture/play.md §3), from `useGameListing`
 * and `games.members`. Pure, so the order and the open seats are testable.
 */

import { sheetPath } from 'game-domain/entityKinds'
import { pilotLabel } from 'game-domain/pilotLabel'
import { resolvePool } from 'salvageunion-reference/rules'
import { playGamesCopy } from '../../messages/play-games'
import type { GameListing } from '../../replica/gameListing'
import type { ReadAnswer } from '../../replica/useTable'
import type { CrewVitals } from '../../rooms/vitals'

type Listing = GameListing
type Members = ReadAnswer<'games.members'>
/** `crew.vitals`: the server's derived maxima, which the seats' HP reads. */
type Vitals = CrewVitals | null

/** A member as the reader knows them: "Sam", "Sam (you)", or "You" for a reader with no name (never "Player 2 (you)"). */
export const memberName = (
  m: { userId: string; displayName: string; unnamed?: true },
  viewerId: string | null
): string =>
  m.userId !== viewerId
    ? m.displayName
    : m.unnamed
      ? playGamesCopy('you')
      : playGamesCopy('nameYou', { name: m.displayName })

/** One row of the seat list. */
export type SeatRow = {
  key: string
  role: 'Mediator' | 'Player' | 'Open'
  who: string
  unit: string
  /**
   * The seat's pilot, as its Compact reads it: the callsign and the sheet the Compact
   * opens, and the mech assigned to them with its link id (null for none). Null
   * for a member with no pilot.
   */
  pilot: { name: string; href: string; mech: string | null; mechId: string | null } | null
  /** The pilot's `current/max` HP, from `crew.vitals`; null while it loads or with no pilot. */
  hp: string | null
}

/** Each pilot's HP as `current/max`, by its row id; an absent current is full (`resolvePool`). */
function hpById(vitals: Vitals | undefined): Map<string, string> {
  const out = new Map<string, string>()
  for (const p of vitals?.pilots ?? []) {
    if (p.maxHP === null) continue
    // `crew.vitals` sends an unset current as null; `resolvePool` reads undefined as full.
    const current = p.currentHP === null ? undefined : p.currentHP
    out.set(p._id, `${resolvePool(current, p.maxHP)}/${p.maxHP}`)
  }
  return out
}

const text = (body: unknown, key: string): string | null => {
  const value = (body as Record<string, unknown> | null)?.[key]
  return typeof value === 'string' && value !== '' ? value : null
}

/** The id links name a row by: its app id, or a template pre-gen's body id. */
const linkId = (row: { appId: string | null; body: unknown }): string | null =>
  row.appId ?? text(row.body, 'id')

/** What says which Mech is whose: a Game's Pilots, Mechs and the links between them. */
export type CrewLinks = Pick<Listing, 'pilots' | 'mechs' | 'softLinks'>

/**
 * Each Pilot's listed Mech by its link id, null for none (r8 C5, LG8-09), the
 * one rule the Game page's Party and the Campaigns card read: the one assigned
 * to it (`mech-to-pilot`), as their sheets say, while both are held alike. So a
 * pregen's spare taken by another player leaves its old Pilot's line. A seat
 * left aboard a Mech when Play went away says nothing here.
 */
export function pilotMechIds({ pilots, mechs, softLinks }: CrewLinks): Map<string, string | null> {
  const linked = new Map<string, string>()
  for (const link of softLinks) {
    if (link.type === 'mech-to-pilot') linked.set(link.to.id, link.from.id)
  }
  const holder = new Map<string, string | null>()
  for (const m of mechs) {
    const id = linkId(m)
    if (id !== null) holder.set(id, m.ownerId)
  }
  const out = new Map<string, string | null>()
  for (const p of pilots) {
    const id = linkId(p)
    if (id === null) continue
    const mechId = linked.get(id) ?? null
    const owner = mechId === null ? undefined : holder.get(mechId)
    out.set(id, owner === undefined || owner === p.ownerId ? mechId : null)
  }
  return out
}

/**
 * The rows, in join order: each member's pilots (or one "Runs the table" /
 * "No character yet" row), then the open seats.
 */
export function seatRows(
  listing: Listing,
  members: Members,
  viewerId: string | null,
  vitals?: Vitals
): { rows: SeatRow[] } {
  const hp = hpById(vitals)
  const mechOfPilot = pilotMechIds(listing)
  const mechName = new Map<string, string>()
  for (const m of listing.mechs) {
    const id = linkId(m)
    if (id !== null) mechName.set(id, text(m.body, 'name') ?? 'a mech')
  }
  const pilotOf = (pilot: Listing['pilots'][number]): NonNullable<SeatRow['pilot']> => {
    const callsign = pilotLabel(pilot.body as Record<string, unknown> | null)
    const id = linkId(pilot)
    const mechId = (id === null ? undefined : mechOfPilot.get(id)) ?? undefined
    const mech = (mechId === undefined ? undefined : mechName.get(mechId)) ?? null
    return {
      name: callsign,
      // The sheet route resolves an app id, a pre-gen's body id or a row id alike.
      href: sheetPath('pilot', id ?? pilot._id),
      mech,
      mechId: mech === null ? null : (mechId ?? null)
    }
  }
  const unitOf = (pilot: Listing['pilots'][number]): string => {
    const { name, mech } = pilotOf(pilot)
    return `${name} · ${mech ?? playGamesCopy('onFootUnit')}`
  }

  const rows: SeatRow[] = []
  const ordered = [...members].sort((a, b) => a.joinedAt - b.joinedAt)
  for (const member of ordered) {
    const pilots = listing.pilots.filter(p => p.ownerId === member.userId)
    const role = member.mediator ? 'Mediator' : 'Player'
    const who = member.userId === viewerId ? `${member.displayName} (you)` : member.displayName
    if (pilots.length === 0) {
      rows.push({
        key: member.userId,
        role,
        who,
        unit: member.mediator ? playGamesCopy('runsTheTable') : playGamesCopy('noPilotYet'),
        pilot: null,
        hp: null
      })
      continue
    }
    for (const pilot of pilots) {
      rows.push({
        key: pilot._id,
        role,
        who,
        unit: unitOf(pilot),
        pilot: pilotOf(pilot),
        hp: hp.get(pilot._id) ?? null
      })
    }
  }
  const open = listing.pilots.filter(p => p.ownerId === null)
  for (const pilot of open) {
    const callsign = pilotLabel(pilot.body as Record<string, unknown> | null)
    rows.push({
      key: pilot._id,
      role: 'Open',
      who: callsign,
      unit: playGamesCopy('waitingForAPlayer'),
      pilot: { ...pilotOf(pilot), name: callsign },
      hp: hp.get(pilot._id) ?? null
    })
  }
  return { rows }
}

/**
 * How many of a Game's players have a Pilot in it. A Mediator needs none, so
 * they count only once they play one.
 */
export function playersReady(
  listing: { pilots: readonly { ownerId: string | null }[] },
  members: readonly { userId: string; displayName: string; mediator: boolean }[]
): { withPilot: number; players: number; waiting: string[] } {
  const holders = new Set(listing.pilots.map(p => p.ownerId))
  const players = members.filter(m => !m.mediator || holders.has(m.userId))
  return {
    withPilot: players.filter(m => holders.has(m.userId)).length,
    players: players.length,
    waiting: players.filter(m => !holders.has(m.userId)).map(m => m.displayName)
  }
}

/** "1 of 2 players has a Pilot.", in the right number. */
export function readyWords(count: number, players: number): string {
  if (players === 1) return playGamesCopy('onePlayerHasAPilot', { count, players })
  return count === 1
    ? playGamesCopy('playersHasAPilot', { count, players })
    : playGamesCopy('playersHaveAPilot', { count, players })
}
