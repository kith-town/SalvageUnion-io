/**
 * A Game hidden with its Kith.town campaign (kith.md §9): every member's own
 * pilots and mechs go home, each noted as owed (`./rejoin.ts`), and the links
 * their going drops are kept here in one `change_log` row (field `hidden`), with
 * their pilots' seats, to put back once everybody's are here again.
 */

import type { LinkShape } from 'game-domain/links/linkRules'
import { conflictingLinks } from 'game-domain/links/linkRules'
import type { ParcelSeat } from '../handoff'
import { seatOf } from '../seats'
import { noteGone } from './rejoin'
import type { GameRow, GameStore, UnitRow } from './store'
import { fromJson } from './store'
import type { GameUnits } from './units'

const HIDDEN = 'hidden'

/** What the units' going drops: every link, and each pilot's seat, by the pilot's id. */
type Kept = { links: LinkShape[]; seats: Record<string, ParcelSeat> }

function keptHere(store: GameStore): Kept {
  const row = store.rows('select after from change_log where field = ?', HIDDEN)[0]
  return row === undefined ? { links: [], seats: {} } : fromJson<Kept>(row.after)
}

/**
 * What goes to each member's Training Bay: the pilots and mechs they brought.
 * One the Game came with (`own`) is its own and waits here, theirs. Asked
 * again, it answers what is still here and forgets nothing it noted before.
 */
export function goingHome(
  store: GameStore,
  own: (game: GameRow, unit: UnitRow) => boolean,
  at: number
): Map<string, string[]> {
  return store.sql.transaction(() => {
    const game = store.requireGame()
    const going = new Map<string, string[]>()
    for (const unit of store.units()) {
      if (unit.ownerId === null || (unit.kind !== 'pilot' && unit.kind !== 'mech')) continue
      if (own(game, unit) || store.member(unit.ownerId) === null) continue
      going.set(unit.ownerId, [...(going.get(unit.ownerId) ?? []), unit.id])
    }
    for (const [userId, ids] of going) noteGone(store, userId, ids, at)
    const leaving = new Set([...going.values()].flat())
    const kept = keptHere(store)
    // One noted before wins over what a unit half way back was linked to by itself.
    const links = store.links().filter(link => {
      const goes = leaving.has(link.from.id) || leaving.has(link.to.id)
      const noted = kept.links.some(k => k.from.id === link.from.id && k.to.id === link.to.id)
      return goes && !noted && conflictingLinks(kept.links, link).length === 0
    })
    const seats: Kept['seats'] = {}
    for (const row of store.rows('select * from seats')) {
      const { pilotId, mount, range, activeEffects, ejected } = seatOf(row)
      // One who stays may be aboard a mech that goes.
      const aboard = mount.kind === 'boarded' && leaving.has(mount.mechId)
      if (leaving.has(pilotId) || aboard) seats[pilotId] = { mount, range, activeEffects, ejected }
    }
    if (links.length > 0 || Object.keys(seats).length > 0) {
      const after: Kept = {
        links: [...kept.links, ...links],
        seats: { ...seats, ...kept.seats }
      }
      store.rows('delete from change_log where field = ?', HIDDEN)
      store.rows(
        'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        HIDDEN,
        JSON.stringify(after),
        'membership',
        null,
        at
      )
    }
    return going
  })
}

/**
 * Everybody's units are back: draw again each link that was dropped, both
 * ends here, and answer the seats to give back (`GameTransit.reseat`). A link the
 * player drew otherwise in their Training Bay meanwhile holds; only the crawler
 * a returning unit boards by itself gives way.
 */
export function relinked(store: GameStore, units: GameUnits): Kept['seats'] {
  return store.sql.transaction(() => {
    const { links, seats } = keptHere(store)
    for (const link of links) {
      if (store.unit(link.from.id) === null || store.unit(link.to.id) === null) continue
      const boards = link.type === 'pilot-to-crawler' || link.type === 'mech-to-crawler'
      if (boards || conflictingLinks(store.links(), link).length === 0) units.writeLink(link)
    }
    store.rows('delete from change_log where field = ?', HIDDEN)
    return seats
  })
}
