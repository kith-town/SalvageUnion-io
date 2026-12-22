/**
 * What a Game's room posts to its table's Discord channel (`./rooms.ts`): the
 * Stop Sign, the Mediator's alert and the table's events. Kith.town runs the
 * Stop Sign for a linked Game: it is told of each showing and lifting, and
 * posts both itself; the bot posts only where Kith.town can't. What says whether the
 * table is stopped goes in order, waiting for nothing else; a post that does
 * not land is told to the Mediator (`noteDiscordMissed`).
 */

import { pressKithStop, resumeKithStop, tellStop } from 'kithtown/kith/worker'
import type { GameActName } from '../rooms/game/acts'
import { noteDiscordMissed } from '../rooms/game/discordMissed'
import type { TableEvent } from '../rooms/game/events'
import type { GameRoomLogic } from '../rooms/game/gameRoomLogic'
import type { StopShown } from '../rooms/game/safety'
import { reportError } from './errorReports'
import type { Heard, StopSignEnv } from './shared/stopSign'
import { kithOf, postStopSign, postTableAlert, postTableEvents } from './shared/stopSign'
import { TableMirror } from './tableMirror'

/** How long after a Stop Sign that did not land it is tried once more. */
const STOP_RETRY_MS = 2_000

/** The room, as its posts need it. */
type PostingRoom = {
  env: StopSignEnv
  logic: () => GameRoomLogic
  gameId: () => string
  waitUntil: (posting: Promise<void>) => void
  /** Something a member reads changed: every socket is served again. */
  changed: () => void
}

export class TableDiscord {
  constructor(private readonly room: PostingRoom) {}

  /** Events to the channel. Posting seals the lines, so a later repeat starts a new one. */
  private readonly mirror = new TableMirror(lines => {
    this.room.logic().events.seal()
    const stops = lines.filter(line => line.stop).map(line => line.text)
    const rest = lines.filter(line => !line.stop).map(line => line.text)
    const { env, gameId } = this.room
    if (rest.length > 0) this.post(() => postTableEvents(env, gameId(), rest), false)
    if (stops.length > 0) this.inOrder(() => this.postLifted(stops))
  })

  add(events: readonly TableEvent[]): void {
    this.mirror.add(events)
  }

  /** The Mediator's alert. */
  alert(message: string): void {
    this.post(
      () => postTableAlert(this.room.env, this.room.gameId(), message, this.runners()),
      true
    )
  }

  /** `actor`'s act, where it showed or lifted the Stop Sign. */
  stopActed(name: GameActName, answer: { ok: boolean; value?: unknown }, actor: string): void {
    if (!answer.ok) return
    if (name === 'safety.showStop' && answer.value !== null) {
      this.stop(answer.value as StopShown, actor)
    }
    if (name === 'safety.liftStop') this.lifted(answer.value as readonly string[], actor)
  }

  /** The Stop Sign, just shown by `actor`: up already, only Kith.town is told, for its GM. */
  private stop({ id, wentUp }: StopShown, actor: string): void {
    const shownAt = this.room.logic().safety.shownAt()
    if (shownAt === null) return
    if (wentUp) this.stopIsUp()
    this.inOrder(() => this.tell(shownAt, id, actor, wentUp))
  }

  /** The Stop Sign went up: a lifting still waiting to post is no longer so, and is dropped. */
  stopIsUp(): void {
    this.mirror.dropStops()
    this.hurry()
  }

  /** The Stop Sign, just lifted by `actor`: its presses come down on Kith.town too. */
  private lifted(ids: readonly string[], actor: string): void {
    if (ids.length === 0) return
    this.inOrder(async () => {
      const { env, gameId } = this.room
      const kith = await kithOf(env, gameId(), actor)
      // Unlinked since Kith.town posted it, the lifting is the bot's to post.
      if (kith === null) this.room.logic().safety.notToldByKith()
      // Not taken there now, Kith.town finds it out as it next tells the room (`hearStop`).
      else
        await resumeKithStop(env.KITH, kith.viewer, kith.campaign, ids).catch(error =>
          console.warn('[stopSign] Kith.town did not take it down', error)
        )
      return 'none'
    })
  }

  private safety: Promise<void> = Promise.resolve()

  /** A post saying the table is stopped or plays on, once the one before it is done. */
  private inOrder(send: () => Promise<Heard>): void {
    const before = this.safety
    this.safety = this.post(() => before.then(send), true)
  }

  /** Never rejects. `always`: a miss is told however lately one was. */
  private post(send: () => Promise<Heard>, always: boolean): Promise<void> {
    const posting = send()
      .then(heard => {
        // A Campaign whose last member left meanwhile has nobody to tell.
        if (typeof heard === 'string' || this.runners().length === 0) return
        if (noteDiscordMissed(this.room.logic(), heard.missed, Date.now(), always))
          this.room.changed()
      })
      .catch(error => reportError(error, { where: 'room.discord' }))
    this.room.waitUntil(posting)
    return posting
  }

  /**
   * The press `id`, told off the site: to Kith.town, which posts it in Discord
   * and tells the Mediator there, and only where it can't, by the bot
   * (`postStop`, for the press that put the sign up).
   */
  private async tell(shownAt: number, id: string, actor: string, wentUp: boolean): Promise<Heard> {
    const { env, gameId } = this.room
    const { safety } = this.room.logic()
    if (safety.shownAt() !== shownAt) return 'none'
    const kith = await kithOf(env, gameId(), actor)
    let byBot: Heard | null = null
    const told = await tellStop({
      press: kith && (() => pressKithStop(env.KITH, kith.viewer, kith.campaign, id)),
      post: async () => {
        byBot = wentUp ? await this.postStop(shownAt) : 'none'
        return byBot === 'landed' ? 'sent' : 'no'
      }
    })
    if (told.kithId !== null) safety.takenByKith(id, told.kithId)
    if (byBot !== null) return byBot
    safety.toldByKith(shownAt)
    // Not posted yet, or not surely: whoever may say it aloud is told, though Kith.town keeps trying.
    if (safety.heardInDiscord(shownAt, told.posted, Date.now())) this.room.changed()
    return told.posted ? 'landed' : 'none'
  }

  /**
   * The Stop Sign shown at `shownAt`, while it is still up. One that did not
   * land is told at once to who can say it aloud, then tried once more where
   * that may help. An answer that only came late means the sign twice in the
   * channel, which is better than not at all.
   */
  private async postStop(shownAt: number): Promise<Heard> {
    const { safety } = this.room.logic()
    const post = async (): Promise<Heard> => {
      if (safety.shownAt() !== shownAt) return 'none'
      const heard = await postStopSign(this.room.env, this.room.gameId(), this.runners())
      if (heard !== 'none' && safety.heardInDiscord(shownAt, heard === 'landed', Date.now()))
        this.room.changed()
      return heard
    }
    return this.twice(post)
  }

  /**
   * The lines that say the sign is lifted, wherever the bot posted the sign itself
   * (Kith.town says it of the ones it posted), unless it is up again by then: tried once more, or the sign would be Discord's last word.
   */
  private postLifted(lines: readonly string[]): Promise<Heard> {
    const { safety } = this.room.logic()
    const post = async (): Promise<Heard> =>
      safety.shownAt() === null && !safety.isToldByKith()
        ? postTableEvents(this.room.env, this.room.gameId(), lines, this.runners())
        : 'none'
    return this.twice(post)
  }

  /** Ends the wait before a second try: a Stop Sign just shown is behind it. */
  private hurry: () => void = () => undefined

  /** `send`, and again a moment later when it missed and that may help. */
  private async twice(send: () => Promise<Heard>): Promise<Heard> {
    const heard = await send()
    if (typeof heard === 'string' || !heard.again) return heard
    await new Promise<void>(resolve => {
      this.hurry = resolve
      setTimeout(resolve, STOP_RETRY_MS)
    })
    return send()
  }

  /** The table runners' ids, whose own channel stands in for an unbound Game's. */
  private runners(): string[] {
    const { store } = this.room.logic()
    return store
      .members()
      .filter(m => store.isTableRunner(m))
      .map(m => m.userId)
  }
}
