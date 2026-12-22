/**
 * The Worker's Cron Triggers (`triggers.crons` in wrangler.jsonc), over the
 * shared database (ADR-057):
 *
 *   - `FEEDBACK_CRON`, hourly: waiting feedback filed as GitHub issues, and
 *     old rows deleted (`sweepFeedback`); and hand-overs still to be handed back
 *     on Kith.town (`payHandBacks`).
 *   - `BACKUP_CRON`, daily: every room's storage into R2 (`backUpRooms`).
 *   - `OLD_ROOMS_CRON`, every minute: the rooms from before people were named by
 *     account id checked or cleared, when asked for (`runOldRooms`).
 *
 * A failure throws, so it reaches Workers Issues as the run's exception: for
 * feedback, notes GitHub refused, or one it filed that could not be marked filed.
 */

import type { KithBinding } from 'kithtown/client'
import { accountRooms, backupRooms, gameRoom } from './roomStubs'
import type { ArchiveBucket, BackupRooms } from './shared/backups'
import { backUpRooms } from './shared/backups'
import type { SharedDb } from './shared/db'
import { sweepFeedback } from './shared/feedback'
import { payHandBacks } from './shared/kithHandBack'
import { runOldRooms } from './shared/oldRooms'

/** Twenty-three minutes past every hour. */
export const FEEDBACK_CRON = '23 * * * *'

/** 04:43 UTC every day, the quietest hour. */
export const BACKUP_CRON = '43 4 * * *'

/** Every minute. */
export const OLD_ROOMS_CRON = '* * * * *'

export type CronEnv = {
  SHARED?: SharedDb
  /**
   * A GitHub token that may open issues on SU-SRD (`wrangler secret put`).
   * Unset, feedback waits, and is dropped after a week.
   */
  GITHUB_FEEDBACK_TOKEN?: string
  /** The private archive bucket the room backups go to (`su-archive`). */
  ARCHIVE?: ArchiveBucket
  /** Kith's gateway; unbound, nothing is handed back. */
  KITH?: KithBinding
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
    // Side by side: neither waits for the other, nor stops it.
    const paid = env.KITH
      ? payHandBacks({ db: env.SHARED, kith: env.KITH, game: gameRoom })
      : Promise.resolve()
    const swept = sweepFeedback(env.SHARED, env.GITHUB_FEEDBACK_TOKEN, fetchImpl, now)
    await Promise.allSettled([paid, swept])
    const result = await swept
    if (result.failed > 0)
      throw new Error(`feedback sweep: GitHub refused ${result.failed} note(s)`)
    await paid
    return
  }
  if (cron === BACKUP_CRON) {
    if (!env.ARCHIVE) throw new Error('cron: no archive bucket bound for the room backup')
    await backUpRooms(env.SHARED, env.ARCHIVE, rooms(), now)
    return
  }
  if (cron === OLD_ROOMS_CRON) {
    // A Preview has no archive to compare with, and runs no crons.
    if (!env.ARCHIVE) return
    const report = await runOldRooms({
      db: env.SHARED,
      archive: env.ARCHIVE,
      rooms: accountRooms()
    })
    if (report?.ok === false)
      throw new Error(`old rooms: ${report.problems.length} kept (person_move.report)`)
    return
  }
  throw new Error(`cron: no job for "${cron}"`)
}
