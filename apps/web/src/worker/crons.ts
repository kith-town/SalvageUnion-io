/**
 * The Worker's Cron Triggers (`triggers` in cloudflare.config.ts), over the
 * shared database (ADR-057):
 *
 *   - `FEEDBACK_CRON`, hourly: waiting feedback filed as GitHub issues, and
 *     old rows deleted (`sweepFeedback`); and hand-overs still to be handed back
 *     on Kith.town (`payHandBacks`), and leavings it has not heard (`tellLeavings`).
 *   - `BACKUP_CRON`, daily: every room's storage into R2 (`backUpRooms`), and the
 *     Campaigns missing on Kith.town counted (`sayMissing`).
 *
 * A failure throws, so it reaches Workers Issues as the run's exception: for
 * feedback, notes GitHub refused, or one it filed that could not be marked filed.
 */

import type { KithBinding } from 'kithtown/client'
import { backupRooms, gameRoom } from './roomStubs'
import type { ArchiveBucket, BackupRooms } from './shared/backups'
import { backUpRooms } from './shared/backups'
import type { SharedDb } from './shared/db'
import { sweepFeedback } from './shared/feedback'
import { sayMissing } from './shared/kithDay'
import { payHandBacks } from './shared/kithHandBack'
import { tellLeavings } from './shared/kithLeaves'

/** Twenty-three minutes past every hour. */
export const FEEDBACK_CRON = '23 * * * *'

/** 04:43 UTC every day, the quietest hour. */
export const BACKUP_CRON = '43 4 * * *'

export type CronEnv = {
  SHARED?: SharedDb
  /**
   * A GitHub token that may open issues on SU-SRD (set by hand).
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
    // Side by side: none waits for another, nor stops it.
    const paid = env.KITH
      ? payHandBacks({ db: env.SHARED, kith: env.KITH, game: gameRoom })
      : Promise.resolve()
    const told = env.KITH
      ? tellLeavings({ db: env.SHARED, kith: env.KITH, game: gameRoom })
      : Promise.resolve()
    const swept = sweepFeedback(env.SHARED, env.GITHUB_FEEDBACK_TOKEN, fetchImpl, now)
    await Promise.allSettled([paid, told, swept])
    const result = await swept
    if (result.failed > 0)
      throw new Error(`feedback sweep: GitHub refused ${result.failed} note(s)`)
    await paid
    await told
    return
  }
  if (cron === BACKUP_CRON) {
    if (env.KITH) await sayMissing(env.SHARED, now)
    if (!env.ARCHIVE) throw new Error('cron: no archive bucket bound for the room backup')
    await backUpRooms(env.SHARED, env.ARCHIVE, rooms(), now)
    return
  }
  throw new Error(`cron: no job for "${cron}"`)
}
