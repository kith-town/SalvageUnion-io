/**
 * "Suggest or report" and `/su feedback` in the shared database (ADR-057): a
 * player's note waits here, then the hourly cron emails it to
 * feedback@salvageunion.io, with no name on it.
 *
 * A note is written first and sent after, so a mail outage or a missing
 * binding loses nothing: the next sweep sends whatever is still waiting. The
 * text goes once sent, and the row once it is a day old, which is as long
 * as the five-a-day limit needs it.
 */

import type { FEEDBACK_REFUSAL, FeedbackKind, FeedbackSource } from 'game-domain/feedback'
import {
  FEEDBACK_DAILY_LIMIT,
  FEEDBACK_MAX,
  FEEDBACK_MIN,
  FEEDBACK_SOURCES
} from 'game-domain/feedback'
import { FEEDBACK_TO } from 'game-domain/feedbackAddress'
import type { FeedbackMailBinding, SweepResult } from 'kithtown/worker/feedback'
import { feedbackDesk } from 'kithtown/worker/feedback'
import type { SharedDb } from './db'

/** SU's desk: the kit's (`kithtown/worker/feedback`), emailing `FEEDBACK_TO`. */
const desk = feedbackDesk({
  to: FEEDBACK_TO,
  name: 'SalvageUnion.io feedback',
  sources: FEEDBACK_SOURCES,
  min: FEEDBACK_MIN,
  max: FEEDBACK_MAX,
  dailyLimit: FEEDBACK_DAILY_LIMIT
})

/** One note as it is sent: `sender` is the account or the Discord id, held for the limit alone. */
export type FeedbackNote = {
  sender: string
  source: FeedbackSource
  kind: FeedbackKind
  text: string
  /** The app path it was sent from (`pagePath`), or null. */
  page: string | null
}

/** Why a note was refused: its words for the sender are `FEEDBACK_REFUSAL[reason]`. */
export type FeedbackRefusal = keyof typeof FEEDBACK_REFUSAL

/** Check the note and the sender's day, and write it to wait for the sweep. */
export function acceptFeedback(
  db: SharedDb,
  note: FeedbackNote,
  now = Date.now()
): Promise<FeedbackRefusal | null> {
  return desk.accept(db, note, now)
}

/** Every note one sender sent: the account is going. */
export function dropFeedbackOf(db: SharedDb, senders: string[]): Promise<void> {
  return desk.dropOf(db, senders)
}

export type { FeedbackMailBinding, SweepResult }

/**
 * The hourly sweep: delete sent rows a day old and notes that waited a week,
 * then email what is waiting through `mail` (the `EMAIL` binding), staging's
 * marked. Without it nothing is sent and the notes wait.
 */
export function sweepFeedback(
  db: SharedDb,
  mail: FeedbackMailBinding | undefined,
  options: { now?: number; staging?: boolean } = {}
): Promise<SweepResult> {
  return desk.sweep(db, mail, options)
}
