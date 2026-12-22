/**
 * What a Game's room posts to its table's Discord channel (`./rooms.ts`): the
 * Stop Sign, the Mediator's alert and the table's events. What says whether the
 * table is stopped goes in order, waiting for nothing else; a post that does
 * not land is told to the Mediator (`noteDiscordMissed`).
 */

import { noteDiscordMissed } from '../rooms/game/discordMissed'
import type { TableEvent } from '../rooms/game/events'
import type { GameRoomLogic } from '../rooms/game/gameRoomLogic'
import { reportError } from './errorReports'
import type { Heard, StopSignEnv } from './shared/stopSign'
import { postStopSign, postTableAlert, postTableEvents } from './shared/stopSign'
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

  /** Post the lines that wait, now. */
  flush(): void {
    this.mirror.flush()
  }

  /** The Mediator's alert. */
  alert(message: string): void {
    this.post(
      () => postTableAlert(this.room.env, this.room.gameId(), message, this.runners()),
      true
    )
  }

  /** The Stop Sign, just shown: a lifting still waiting to post is no longer so, and is dropped. */
  stop(): void {
    const shownAt = this.room.logic().safety.shownAt()
    if (shownAt === null) return
    this.mirror.dropStops()
    this.hurry()
    this.inOrder(() => this.postStop(shownAt))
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
    return this.twice(post, post)
  }

  /**
   * The lines that say the sign is lifted, wherever the sign itself posts: tried
   * once more, unless it is up again, or the sign would be Discord's last word.
   */
  private postLifted(lines: readonly string[]): Promise<Heard> {
    const post = () => postTableEvents(this.room.env, this.room.gameId(), lines, this.runners())
    return this.twice(post, async () =>
      this.room.logic().safety.shownAt() === null ? post() : 'none'
    )
  }

  /** Ends the wait before a second try: a Stop Sign just shown is behind it. */
  private hurry: () => void = () => undefined

  /** `first`, then `again` a moment later when it missed and that may help. */
  private async twice(first: () => Promise<Heard>, again: () => Promise<Heard>): Promise<Heard> {
    const heard = await first()
    if (typeof heard === 'string' || !heard.again) return heard
    await new Promise<void>(resolve => {
      this.hurry = resolve
      setTimeout(resolve, STOP_RETRY_MS)
    })
    return again()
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
