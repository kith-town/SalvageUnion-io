/**
 * The Worker's Cron Triggers (`triggers` in cloudflare.config.ts), over the
 * shared database (ADR-057):
 *
 *   - `FEEDBACK_CRON`, hourly: waiting feedback emailed, and old rows deleted
 *     (`sweepFeedback`), after links an older Worker saved are copied across (`catchUp`).
 *   - `BACKUP_CRON`, daily: every room's storage into R2 (`backUpRooms`), and the
 *     Campaigns missing on Kith.town counted (`sayMissing`), and each linked one held against
 *     Kith.town's own (`KithCampaigns.check`).
 *
 * A failure throws, so it reaches Workers Issues as the run's exception: for
 * feedback, notes the mail refused, or one it sent that could not be marked sent.
 */

import type { BotRelay } from 'game-domain/botWire'
import type { KithBinding } from 'kithtown/client'
import { kithDepsOf } from './kithDeps'
import { backupRooms } from './roomStubs'
import type { ArchiveBucket, BackupRooms } from './shared/backups'
import { backUpRooms } from './shared/backups'
import type { SharedDb } from './shared/db'
import type { FeedbackMailBinding } from './shared/feedback'
import { sweepFeedback } from './shared/feedback'
import { catchUp, sayMissing } from './shared/kithDay'
import { kithOf } from './shared/kithGames'

/** Twenty-three minutes past every hour. */
export const FEEDBACK_CRON = '23 * * * *'

/** 04:43 UTC every day, the quietest hour. */
export const BACKUP_CRON = '43 4 * * *'

export type CronEnv = {
  SHARED?: SharedDb
  /** Cloudflare Email Sending. Unset, feedback waits, and is dropped after a week. */
  EMAIL?: FeedbackMailBinding
  /** Which site this is: feedback from `staging` says so. */
  SITE_ENV?: string
  /** The private archive bucket the room backups go to (`su-archive`). */
  ARCHIVE?: ArchiveBucket
  /** Kith's gateway; unbound, nothing is checked against it. */
  KITH?: KithBinding
  /** The bot's relay, which says what channels a Mediator can see. */
  BOT?: BotRelay
}

/** Run the job a Cron Trigger names. */
export async function runCron(
  cron: string,
  env: CronEnv,
  now = Date.now(),
  rooms: () => BackupRooms = backupRooms
): Promise<void> {
  if (!env.SHARED) throw new Error('cron: no shared database bound')
  if (cron === FEEDBACK_CRON) {
    await catchUp(env.SHARED)
    const result = await sweepFeedback(env.SHARED, env.EMAIL, {
      now,
      staging: env.SITE_ENV === 'staging'
    })
    if (result.failed > 0)
      throw new Error(`feedback sweep: ${result.failed} note(s) could not be emailed`)
    return
  }
  if (cron === BACKUP_CRON) {
    if (env.KITH) await sayMissing(env.SHARED, now)
    if (!env.ARCHIVE) throw new Error('cron: no archive bucket bound for the room backup')
    try {
      await backUpRooms(env.SHARED, env.ARCHIVE, rooms(), now)
    } finally {
      // Last: many Campaigns, or a slow Kith.town, never cost a night's backup.
      if (env.KITH) {
        await kithOf(kithDepsOf({ ...env, SHARED: env.SHARED })).check()
      }
    }
    return
  }
  throw new Error(`cron: no job for "${cron}"`)
}
