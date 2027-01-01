import type { StopHeard, StopState, StopViewer } from 'kithtown/kith/worker'
import {
  forgetStopPresser,
  hearKithStop,
  liftStop,
  NO_STOP,
  pressStop,
  stopSeen,
  stopTaken
} from 'kithtown/kith/worker'
import { RoomRefusal } from '../refusal'
import type { GameStore } from './store'

/**
 * A Game's Safety Protocols (Core Book pp.12-13): the Stop Sign, as every
 * Kith.town site runs it (the kit's `StopState`). Kith.town keeps it for a
 * linked Game; the room keeps a copy, so it is on every screen at once and
 * still works while Kith.town is away.
 *
 * - **The Stop Sign:** any member shows it, with no reason asked, and every
 *   screen asks the table to pause without saying who. Only the Mediator is
 *   told who. Whoever showed it lifts it, until somebody else shows it too;
 *   the table runner always may.
 * - **Discord:** each showing posts fixed words to the Game's channel, by
 *   Kith.town for a linked Game, else by the bot; there is no opt-in, and
 *   unbinding the channel is how it stops. Its lifting posts too (`events.ts`),
 *   by whichever posted the showing. The Durable Object posts
 *   (`../../worker/tableDiscord.ts`).
 * - **Missed:** a post that did not land is told to whoever showed the sign and
 *   the table runner, who can say it aloud.
 */

export type StopSignRead = {
  /**
   * `by`: who showed it, for the Mediator alone. `missed`: the channel did not
   * get it; only its shower and the table runner are told.
   */
  stop: { shownAt: number; mine: boolean; by?: string; missed?: true } | null
  mayLift: boolean
}

/** What the Feed says as the sign goes up or down, naming nobody. */
export const STOP_SAID = {
  up: 'The Stop Sign is up. Play is paused.',
  down: 'The Stop Sign is lifted. Play resumes.'
} as const

/** A showing the room took: the press's id, and whether the sign was down before it. */
export type StopShown = { id: string; wentUp: boolean }

type StopRow = {
  updatedAt: number
  state: StopState
  /** When a post of the sign that is up failed to land. */
  missedAt: number | null
  /** Kith.town told Discord of the pause that is up, so it says when play resumes as well. */
  toldByKith: boolean
}

export class GameSafety {
  constructor(private readonly store: GameStore) {}

  /** The Stop Sign as a member's screen reads it, saying who showed it to the Mediator alone; null for a non-member. */
  stopSign(actor: string): StopSignRead | null {
    const member = this.store.member(actor)
    if (member === null) return null
    const row = this.row()
    const seen = stopSeen(row.state, this.viewer(actor))
    if (seen === null) return { stop: null, mayLift: false }
    const { at, mine, by, mayLift } = seen
    return {
      stop: {
        shownAt: at,
        mine,
        ...(by === undefined ? {} : { by }),
        ...(row.missedAt !== null && (mine || this.store.isTableRunner(member))
          ? { missed: true as const }
          : {})
      },
      mayLift
    }
  }

  /**
   * Show the Stop Sign, as the press `id`: the game is paused for everyone.
   * Shown by somebody else while it is up, it is theirs as well; null for
   * somebody whose own is up already, which changes nothing.
   */
  showStop(actor: string, id: string, at: number): StopShown | null {
    return this.store.sql.transaction(() => {
      const { displayName } = this.store.requireMember(actor)
      const row = this.row()
      const press = { id, account: actor, name: displayName || 'Someone', gm: this.mediator() }
      const pressed = pressStop(row.state, press, at)
      if (pressed.id !== id) return null
      const wentUp = row.state.at === null
      this.write({
        state: pressed.state,
        missedAt: wentUp ? null : row.missedAt,
        toldByKith: wentUp ? false : row.toldByKith,
        updatedAt: at
      })
      return { id, wentUp }
    })
  }

  /**
   * Lift the Stop Sign and resume play: whoever showed it, or the table runner.
   * With `shownAt`, only the one shown then: a newer one stays up. The presses
   * it was, for Kith.town; none where nothing was lifted.
   */
  liftStop(actor: string, at: number, shownAt?: number): readonly string[] {
    return this.store.sql.transaction(() => {
      this.store.requireMember(actor)
      const row = this.row()
      if (row.state.at === null) return []
      if (shownAt !== undefined && shownAt !== row.state.at) return []
      const lifted = liftStop(row.state, this.viewer(actor), row.state.at)
      if (lifted === null) {
        throw new RoomRefusal('Only whoever showed the Stop Sign, or the Mediator, can lift it')
      }
      this.write({ ...row, state: lifted.state, missedAt: null, updatedAt: at })
      return lifted.ids
    })
  }

  /** Kith.town took the press `id`, as `kithId`. */
  takenByKith(id: string, kithId: string): void {
    this.store.sql.transaction(() => {
      const row = this.row()
      this.write({ ...row, state: stopTaken(row.state, id, kithId) })
    })
  }

  /** Kith.town told Discord of the sign shown at `shownAt`, and will say when play resumes. */
  toldByKith(shownAt: number): void {
    const row = this.row()
    // Or of the one just lifted, before Kith.town answered.
    const last = row.state.at ?? row.state.over
    if (last === shownAt) this.write({ ...row, toldByKith: true })
  }

  /** Kith.town no longer has the Game: it says nothing of the sign's lifting. */
  notToldByKith(): void {
    const row = this.row()
    if (row.toldByKith) this.write({ ...row, toldByKith: false })
  }

  /** Whether Kith.town told Discord of the sign that is up, or of the last one. */
  isToldByKith(): boolean {
    return this.row().toldByKith
  }

  /**
   * What Kith.town says of the sign, taken: up or down here as it is there.
   * `lifted`: the presses it still has up that were lifted here. `now`: how it
   * changed on the screens here, if it did.
   */
  hearKith(told: StopHeard, at: number): { lifted: string[]; now: 'up' | 'down' | null } {
    return this.store.sql.transaction(() => {
      const row = this.row()
      // The sign here names one of each: a Campaign has one Mediator.
      const up = told.up.map(({ id, name, accounts, gms }) => ({
        id,
        name,
        account: accounts[0] ?? null,
        gm: gms[0] ?? null
      }))
      const { state, lifted } = hearKithStop(row.state, { rev: told.rev, up }, at)
      const was = row.state.at !== null
      const is = state.at !== null
      this.write({
        state,
        missedAt: is ? row.missedAt : null,
        // Shown on Kith.town, or on another site: Kith.town told its Discord.
        toldByKith: is && !was ? true : row.toldByKith,
        updatedAt: at
      })
      return { lifted, now: is === was ? null : is ? 'up' : 'down' }
    })
  }

  /** Somebody left, or their account is gone: the pause stays up, with nothing left of whose it was. */
  forget(userId: string): void {
    const row = this.row()
    if (row.state.at !== null) this.write({ ...row, state: forgetStopPresser(row.state, userId) })
  }

  /**
   * Whether the post of the sign shown at `shownAt` reached the channel; true
   * when what a member reads changed.
   */
  heardInDiscord(shownAt: number, landed: boolean, at: number): boolean {
    return this.store.sql.transaction(() => {
      const row = this.row()
      if (row.state.at !== shownAt || landed === (row.missedAt === null)) return false
      this.write({ ...row, missedAt: landed ? null : at, updatedAt: at })
      return true
    })
  }

  /** When the sign that is up was shown; null when none is. */
  shownAt(): number | null {
    return this.row().state.at
  }

  /** When the Stop Sign last changed; 0 before it was first touched. */
  updatedAt(): number {
    return this.row().updatedAt
  }

  private viewer(actor: string): StopViewer {
    const member = this.store.member(actor)
    return { account: actor, runs: member !== null && this.store.isTableRunner(member) }
  }

  private mediator(): string | null {
    return this.store.members().find(member => member.mediator)?.userId ?? null
  }

  private row(): StopRow {
    const row = this.store.rows('select * from stop_sign where id = 1')[0]
    if (row === undefined) {
      return { updatedAt: 0, state: NO_STOP, missedAt: null, toldByKith: false }
    }
    const shownAt = row.shown_at === null ? null : Number(row.shown_at)
    const state = typeof row.state === 'string' ? (JSON.parse(row.state) as StopState) : NO_STOP
    return {
      updatedAt: Number(row.updated_at),
      // A Worker from before `state`, or rolled back to one, wrote the older columns alone.
      state: state.at === shownAt ? state : this.before(state, row.shown_by, shownAt),
      missedAt: row.missed_at === null ? null : Number(row.missed_at),
      toldByKith: Number(row.told_by_kith) === 1
    }
  }

  /** A sign shown, or lifted, by a Worker that kept no `state`, over the `last` one kept. */
  private before(last: StopState, shownBy: unknown, shownAt: number | null): StopState {
    const lifted = [...last.lifted, ...last.presses.map(press => press.id)]
    if (shownAt === null) return { ...last, at: null, presses: [], lifted }
    const member = typeof shownBy === 'string' ? this.store.member(shownBy) : null
    return {
      ...last,
      lifted,
      at: shownAt,
      presses: [
        {
          id: `before-${shownAt}`,
          account: member?.userId ?? null,
          name: member?.displayName ?? '',
          gm: this.mediator(),
          onKith: false
        }
      ]
    }
  }

  private write({ state, missedAt, toldByKith, updatedAt }: StopRow): void {
    const [only, another] = state.presses
    this.store.rows(
      `insert into stop_sign (id, shown_by, shown_at, missed_at, state, told_by_kith, updated_at)
       values (1, ?, ?, ?, ?, ?, ?)
       on conflict (id) do update set shown_by = excluded.shown_by, shown_at = excluded.shown_at,
         missed_at = excluded.missed_at, state = excluded.state,
         told_by_kith = excluded.told_by_kith, updated_at = excluded.updated_at`,
      another === undefined ? (only?.account ?? null) : null,
      state.at,
      missedAt,
      JSON.stringify(state),
      toldByKith ? 1 : 0,
      updatedAt
    )
  }
}
