/**
 * The Campaigns page's cards (ADR-052 §4), pure, so `PlayLanding` only lays
 * them out: a Campaign's card (`CampaignCard`) carries its chips and its
 * crew's pictures, each its pilot's sheet.
 */

import { sheetPath } from 'game-domain/entityKinds'
import type { Photo } from 'game-domain/schemas/photo'
import { PhotoSchema } from 'game-domain/schemas/photo'
import { pool, VITAL } from '../lib/units/readings'
import type { UnitReading } from '../lib/units/unitModel'
import { playCopy } from '../messages/play'
import type { CrewVitals } from '../rooms/vitals'
import type { CrewLinks } from './games/seatRows.model'
import { pilotMechIds } from './games/seatRows.model'

/** A label-first chip on a Game's card: `LAST PLAYED | 2 days ago`. */
export type HubChip = { key: string; label: string; value?: string }

/**
 * A Game's chips, in order: its open proposals, when it last played, its next
 * plan, and its Discord channel, once one is bound.
 */
export function gameChips(args: {
  /** The bound channel as `#salvage-run`; null or absent with none. */
  channel?: string | null
  /** Proposals still open: the viewer's to answer and the ones they sent (r7 C11). */
  pending?: number
  /** When the table last played, as it reads (`2 days ago`); null or absent when it never has. */
  played?: string | null
  /** The next plan (`sessionPlans`); null or absent with none. */
  next?: string | null
}): HubChip[] {
  const { channel, pending = 0, played, next } = args
  return [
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

type CrewPilot = Pick<
  CrewVitals['pilots'][number],
  '_id' | 'linkId' | 'appId' | 'ownerId' | 'name' | 'currentHP' | 'maxHP' | 'currentAP' | 'maxAP'
>
type CrewMech = Pick<
  CrewVitals['mechs'][number],
  '_id' | 'linkId' | 'ownerId' | 'name' | 'currentSP' | 'maxSP'
>

/** What a Campaign's card reads: its crew's vitals (`crew.vitals`) and their records (`useGameListing`). */
export type CrewSources = {
  listing: CrewLinks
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
  /** What says they, or their Mech, are Down (`UnitDown`). */
  readings: UnitReading[]
}

/**
 * A Campaign's pilots on its card, the viewer's own first. Spares nobody holds
 * (a template's unassigned pregens) are the Mediator's to hand out, so a plain
 * player's card leaves them out (r8 C8, LG8-19). A Mech is listed once, under
 * one Pilot (r8 C5, `pilotMechIds`).
 */
export function crewPortraits(
  { listing, pilots, mechs }: CrewSources,
  viewerId: string | null = null,
  /** The viewer runs this table: its unassigned spares are listed. */
  runsTable = true
): CrewPortrait[] {
  const mechOf = new Map(mechs.map(m => [m.linkId ?? m._id, m]))
  const listed = pilotMechIds(listing)
  const mine = (p: CrewPilot) => viewerId !== null && p.ownerId === viewerId
  return pilots
    .filter(p => runsTable || p.ownerId !== null)
    .toSorted((a, b) => Number(mine(b)) - Number(mine(a)))
    .map(p => {
      const id = p.linkId ?? p.appId ?? p._id
      const body = listing.pilots.find(row => row._id === id || row._id === p._id)?.body
      const mech = mechOf.get(listed.get(id) ?? '')
      return {
        id: p._id,
        name: p.name,
        href: sheetPath('pilot', id),
        mech: mech?.name,
        photo: PhotoSchema.safeParse((body as { photo?: unknown } | undefined)?.photo).data,
        classRef: bodyText(body, 'classRef'),
        readings: [
          ...pool(VITAL.hp, p.currentHP, p.maxHP),
          ...(mech ? pool(VITAL.sp, mech.currentSP, mech.maxSP) : [])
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
