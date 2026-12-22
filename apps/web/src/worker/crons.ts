/**
 * The Worker's Cron Triggers (`triggers.crons` in wrangler.jsonc), over the
 * shared database (ADR-057):
 *
 *   - `FEEDBACK_CRON`, hourly: waiting feedback filed as GitHub issues, and
 *     old rows deleted (`sweepFeedback`).
 *   - `BACKUP_CRON`, daily: every room's storage into R2 (`backUpRooms`).
 *   - `PERSON_MOVE_CRON`, every minute: the move of people to their account ids,
 *     when asked for (`runPersonMove`).
 *
 * A failure throws, so it reaches Workers Issues as the run's exception: for
 * feedback, notes GitHub refused, or one it filed that could not be marked filed.
 */

import { d1Sql } from 'kithtown/worker/d1'
import { backupRooms, moveRooms } from './roomStubs'
import type { ArchiveBucket, BackupRooms } from './shared/backups'
import { backUpRooms } from './shared/backups'
import type { SharedDb } from './shared/db'
import { sweepFeedback } from './shared/feedback'
import { moveState } from './shared/people'
import { runPersonMove } from './shared/personMove'

/** Twenty-three minutes past every hour. */
export const FEEDBACK_CRON = '23 * * * *'

/** 04:43 UTC every day, the quietest hour. */
export const BACKUP_CRON = '43 4 * * *'

/** Every minute. */
export const PERSON_MOVE_CRON = '* * * * *'

export type CronEnv = {
  SHARED?: SharedDb
  /**
   * A GitHub token that may open issues on SU-SRD (`wrangler secret put`).
   * Unset, feedback waits, and is dropped after a week.
   */
  GITHUB_FEEDBACK_TOKEN?: string
  /** The private archive bucket the room backups go to (`su-archive`); not on a Preview. */
  ARCHIVE?: ArchiveBucket
}

/** Run the job a Cron Trigger names. */
export async function runCron(
  cron: string,
  env: CronEnv,
  now = Date.now(),
  fetchImpl: typeof fetch = fetch,
  rooms: () => BackupRooms = backupRooms
): Promise<void> {
  if (!env.SHARED) throw new Error('cron: no shared database bound')
  if (cron === FEEDBACK_CRON) {
    const result = await sweepFeedback(env.SHARED, env.GITHUB_FEEDBACK_TOKEN, fetchImpl, now)
    if (result.failed > 0)
      throw new Error(`feedback sweep: GitHub refused ${result.failed} note(s)`)
    return
  }
  if (cron === BACKUP_CRON) {
    if (!env.ARCHIVE) throw new Error('cron: no archive bucket bound for the room backup')
    // Rooms half way through the move are no backup; the move keeps one of its own.
    if ((await moveState(env.SHARED)).paused) throw new Error('cron: saving is paused, no backup')
    await backUpRooms(env.SHARED, env.ARCHIVE, rooms(), now)
    return
  }
  if (cron === PERSON_MOVE_CRON) {
    // A Preview has no archive to back up to, and runs no crons.
    if (!env.ARCHIVE) return
    const report = await runPersonMove({
      db: env.SHARED,
      sql: d1Sql(env.SHARED),
      archive: env.ARCHIVE,
      rooms: moveRooms()
    })
    if (report?.ok === false) throw new Error(`person ${report.ask}: ${report.problems.join('; ')}`)
    return
  }
  throw new Error(`cron: no job for "${cron}"`)
}
