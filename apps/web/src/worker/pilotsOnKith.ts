/**
 * A Campaign's players on Kith.town: each one's pilot, said as it changes in the
 * room, whichever page or device changed it (`./shared/kithPilot.ts`).
 */

import { publicPath } from 'game-domain/entityKinds'
import { pilotLabelOf } from 'game-domain/pilotLabel'
import type { KithBinding } from 'kithtown/client'
import { SITE_URL } from '../lib/siteUrl'
import type { GameStore } from '../rooms/game/store'
import { pilotIsDead } from '../rooms/vitals'
import { reportError } from './errorReports'
import type { RoomEnv, RoomState } from './room'
import type { PilotShown } from './shared/kithPilot'
import { tellPilot } from './shared/kithPilot'
import { sharedDb } from './shared/roomRows'

const unsaved = (error: unknown) => reportError(error, { where: 'room.kith' })

/** The pilot a player plays here, as Kith.town shows it: their first alive with a name. */
export function pilotShown(store: GameStore, person: string): PilotShown | null {
  for (const pilot of store.units('pilot')) {
    if (pilot.ownerId !== person) continue
    const name = pilotLabelOf(pilot.body)
    if (name === null || pilotIsDead(store, pilot)) continue
    const sheetUrl = pilot.publicRead ? `${SITE_URL}${publicPath('pilot', pilot.id, name)}` : null
    return { name, sheetUrl }
  }
  return null
}

/** A player with no pilot to show; Kith.town shows none for somebody new. */
const NONE = 'null'
/** What Kith.town shows of them isn't known: said once more, whatever it is now. */
const UNKNOWN = 'unknown'

/**
 * Each member's, by their name here; nobody's once the Campaign is gone. Its
 * Mediator's too: Kith.town, which keeps who runs the campaign there, puts
 * nothing on a GM's seat.
 */
function shownNow(store: GameStore): Map<string, string> {
  if (store.game() === null) return new Map()
  return new Map(store.members().map(m => [m.userId, JSON.stringify(pilotShown(store, m.userId))]))
}

const mediatorOf = (store: GameStore): string | null =>
  store.game() === null ? null : (store.members().find(m => m.mediator)?.userId ?? null)

/** What Kith.town was last told of each player, how often the alarm has tried since, and when it is next due. */
type Kept = { told: Record<string, string>; tries: number; due: number }

const KEPT = 'kith-pilots-2'
/**
 * What was kept until Dec 25, 2026: a pilot whose player had no seat on Kith.town counted as said,
 * and wasn't said again when they got one. So everybody's is said once more.
 */
const KEPT_BEFORE = 'kith-pilots'
const FIRST_WAIT_MS = 60_000
/** How long one Kith.town didn't answer in time may still land there. */
const LANDS_MS = 30_000
/** A minute, doubled each time: about 17 hours, then the next change or page opening says it. */
const MAX_TRIES = 10

export class PilotsOnKith {
  /** What each player's was when last looked at, so an op that moves none asks nothing. */
  private seen = new Map<string, string>()
  /** Who mediates it: one who hands it over has a player's seat on Kith.town from then. */
  private mediator: string | null = null
  /** Kept in the room's storage: what differs from it is still to say, whatever happened since. */
  private told = new Map<string, string>()
  private tries = 0
  private due = 0
  /** When Kith.town last failed to answer about each, since this room woke. */
  private readonly missed = new Map<string, number>()
  private readonly telling = new Map<string, Promise<boolean>>()

  constructor(
    private readonly ctx: RoomState,
    private readonly env: RoomEnv,
    private readonly store: GameStore,
    /** Has the room's alarm say what is left (`again`), this many ms from now. */
    private readonly alarm: (wait: number) => Promise<void>
  ) {
    // After the room's own migration and reference data (`./room.ts`).
    void ctx.blockConcurrencyWhile(async () => {
      this.seen = shownNow(store)
      this.mediator = mediatorOf(store)
      const kept = await ctx.storage.get<Kept>(KEPT)
      if (kept === undefined) await this.startOver()
      else {
        this.told = new Map(Object.entries(kept.told))
        this.tries = kept.tries
        this.due = kept.due
      }
      if (this.left().length > 0 && this.tries <= MAX_TRIES)
        await this.alarm(Math.max(this.due - Date.now(), FIRST_WAIT_MS))
    })
  }

  /** Nothing kept says what Kith.town has of anybody here, or of whoever left with it still to say. */
  private async startOver(): Promise<void> {
    const before = await this.ctx.storage.get<Kept>(KEPT_BEFORE)
    const people = [...this.seen.keys(), ...Object.keys(before?.told ?? {})]
    this.told = new Map(people.map(who => [who, UNKNOWN]))
    if (before === undefined || this.store.game() === null) return
    await this.ctx.storage.put(KEPT, { told: Object.fromEntries(this.told), tries: 0, due: 0 })
    await this.ctx.storage.delete(KEPT_BEFORE)
  }

  /** Who plays which pilot now, by their name here; null once the Campaign is gone. */
  shown(): (PilotShown & { person: string })[] | null {
    if (this.store.game() === null) return null
    return this.store.members().flatMap(({ userId: person }) => {
      const shown = pilotShown(this.store, person)
      return shown === null ? [] : [{ person, ...shown }]
    })
  }

  /** Whose pilot Kith.town has yet to hear of as it is now. */
  private left(): string[] {
    const now = shownNow(this.store)
    if (now.size === 0) return []
    const people = new Set([...now.keys(), ...this.told.keys()])
    return [...people].filter(who => (this.told.get(who) ?? NONE) !== (now.get(who) ?? NONE))
  }

  private keep(): void {
    // A Campaign that ended has wiped its storage: nothing goes back into it.
    if (this.store.game() === null) return
    const kept: Kept = { told: Object.fromEntries(this.told), tries: this.tries, due: this.due }
    void this.ctx.storage.put(KEPT, kept).catch(unsaved)
  }

  /** The alarm says what is left, later each time it finds Kith.town away. */
  private async later(): Promise<void> {
    if (this.store.game() === null) return
    // One already due keeps its time: a page opened meanwhile puts nobody else's off.
    if (this.due <= Date.now()) this.due = Date.now() + FIRST_WAIT_MS * 2 ** this.tries
    this.keep()
    await this.alarm(this.due - Date.now()).catch(unsaved)
  }

  /** After a change: whoever's pilot now reads another way on Kith.town is said there. */
  changed(): void {
    const before = this.seen
    this.seen = shownNow(this.store)
    const was = this.mediator
    this.mediator = mediatorOf(this.store)
    const handed = was !== this.mediator ? was : null
    if (handed !== null && this.seen.has(handed)) this.told.set(handed, UNKNOWN)
    const anew = [...this.seen].filter(
      ([who, now]) => (before.get(who) ?? NONE) !== now || who === handed
    )
    // Kith.town forgets a player who left with their seat, unless it kept that: taken off either way.
    const gone = [...before.keys()].filter(who => this.seen.size > 0 && !this.seen.has(who))
    if (anew.length + gone.length > 0) this.tries = this.due = 0
    for (const who of gone) {
      this.told.set(who, UNKNOWN)
      void this.tell(who)
    }
    for (const [who] of anew) void this.tell(who)
  }

  /** Every player's, to say again in a minute: Kith.town heard nothing of them for a while. */
  async tellAll(): Promise<void> {
    // One begun before this answers for what it asked then.
    await Promise.all(this.telling.values())
    for (const who of this.seen.keys()) this.told.set(who, UNKNOWN)
    this.tries = this.due = 0
    await this.later()
  }

  /** From the room's alarm, which others set too: what is left, once it is due. */
  async again(): Promise<void> {
    const left = this.left()
    if (left.length === 0 || this.tries > MAX_TRIES) return
    const wait = this.due - Date.now()
    if (wait > 0) return this.alarm(wait)
    this.tries += 1
    this.keep()
    if (this.tries <= MAX_TRIES) await Promise.all(left.map(who => this.tell(who)))
  }

  /** The pilot they play now, on their Kith.town seat; false when it is still to say. */
  tell(person: string): Promise<boolean> {
    // One at a time, each saying what is played by its turn: the last one said is the last there.
    const said = (this.telling.get(person) ?? Promise.resolve(true)).then(() => this.say(person))
    this.telling.set(person, said)
    void said.then(() => {
      if (this.telling.get(person) === said) this.telling.delete(person)
    })
    return said
  }

  /** After what is being said of them, if anything: nothing of theirs is on its way to Kith.town. */
  async settled(person: string): Promise<void> {
    await this.telling.get(person)
  }

  private async say(person: string): Promise<boolean> {
    const db = sharedDb(this.env)
    const gameId = this.ctx.id.name
    if (db === undefined || gameId === undefined || this.store.game() === null) return true
    const { KITH, TEST_AUTH } = this.env as { KITH?: KithBinding; TEST_AUTH?: string }
    const kith = TEST_AUTH === 'true' ? undefined : KITH
    const shown = this.store.member(person) === null ? null : pilotShown(this.store, person)
    const now = JSON.stringify(shown)
    const anew = (this.told.get(person) ?? NONE) !== now
    // The alarm before Kith.town is asked: a room restarted midway still says it.
    const linked = async () => {
      if (!anew) return
      this.told.set(person, UNKNOWN)
      await this.later()
    }
    const taken = await tellPilot({ db, kith, linked }, { gameId, person }, shown).catch(error => {
      console.warn('[kith] a pilot was not told to Kith.town', error)
      return false
    })
    if (!taken) {
      // It may have landed though the answer didn't, or land yet.
      this.told.set(person, UNKNOWN)
      this.missed.set(person, Date.now())
      await this.later()
    } else if (anew || this.tries > 0) {
      // One missed just now may land after this: said once more, by the alarm.
      if (Date.now() - (this.missed.get(person) ?? 0) < LANDS_MS) this.told.set(person, UNKNOWN)
      else if (shown === null && this.store.member(person) === null) this.told.delete(person)
      else this.told.set(person, now)
      // Kith.town answers again: whoever is left is tried afresh.
      const again = this.tries > 0
      if (again || this.left().length === 0) this.tries = this.due = 0
      this.keep()
      if (again && this.left().length > 0) await this.later()
    }
    return taken
  }
}
