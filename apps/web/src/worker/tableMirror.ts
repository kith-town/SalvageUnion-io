/** A Game's events on their way to its bound Discord channel, a burst as one message (`./rooms.ts`). */

import type { TableEvent } from '../rooms/game/events'
import { isMirrored } from '../rooms/game/events'

/** How long the table must be quiet before its events post to Discord. */
const MIRROR_QUIET_MS = 3_000

/** The longest a burst of events waits to post. */
const MIRROR_MAX_MS = 10_000

/** One line as it waits; `stop`, the Stop Sign's, which follows wherever the sign itself posts. */
export type MirrorLine = { text: string; stop: boolean }

export class TableMirror {
  /** The lines waiting to post, by event id: a merged repeat rewrites its own. */
  private readonly waiting = new Map<string, MirrorLine>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private since = 0

  constructor(private readonly post: (lines: MirrorLine[]) => void) {}

  /**
   * Mirror events: they post once the table has been quiet for
   * `MIRROR_QUIET_MS`, or `MIRROR_MAX_MS` after the burst began. A private
   * event never enters (`isMirrored`).
   */
  add(events: readonly TableEvent[]): void {
    const lines = events.filter(isMirrored)
    if (lines.length === 0) return
    if (this.waiting.size === 0) this.since = Date.now()
    for (const event of lines) {
      this.waiting.set(event._id, { text: event.text, stop: event.kind === 'stop' })
    }
    if (this.timer !== null) clearTimeout(this.timer)
    const wait = Math.max(0, Math.min(MIRROR_QUIET_MS, this.since + MIRROR_MAX_MS - Date.now()))
    this.timer = setTimeout(() => this.flush(), wait)
  }

  /** Forget the Stop Sign's lines that wait: what they say is no longer so. */
  dropStops(): void {
    for (const [id, line] of this.waiting) if (line.stop) this.waiting.delete(id)
  }

  /** Post what waits, now. */
  flush(): void {
    if (this.timer === null) return
    clearTimeout(this.timer)
    this.timer = null
    const lines = [...this.waiting.values()]
    this.waiting.clear()
    if (lines.length > 0) this.post(lines)
  }
}
