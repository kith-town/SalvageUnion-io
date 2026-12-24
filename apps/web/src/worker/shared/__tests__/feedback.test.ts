import { describe, expect, it } from 'bun:test'
import { FEEDBACK_DAILY_LIMIT, FEEDBACK_MAX } from 'game-domain/feedback'
import type { FeedbackMailBinding, FeedbackNote } from '../feedback'
import { acceptFeedback, dropFeedbackOf, sweepFeedback } from '../feedback'
import { testDb } from './d1'

/** Feedback waits in the shared database, then the hourly cron emails it (ADR-057). */

const DAY = 86_400_000
const NOW = Date.UTC(2026, 9, 25, 12)

const note = (over: Partial<FeedbackNote> = {}): FeedbackNote => ({
  sender: 'user:u-1',
  source: 'app',
  kind: 'report',
  text: 'The Mule page lists no systems.',
  page: '/chassis/mule/',
  ...over
})

/** A stand-in email binding that keeps what it sends, or refuses every one. */
function mailbox(ok = true) {
  const sent: { to: string; subject: string; text: string }[] = []
  const mail: FeedbackMailBinding = {
    send: async message => {
      if (!ok) throw new Error('no')
      sent.push(message)
    }
  }
  return { mail, sent }
}

const rows = (db: ReturnType<typeof testDb>) =>
  db.sqlite.query('select id, text, issue, attempts from feedback order by id').all()

describe('acceptFeedback', () => {
  it('holds a note to its bounds and five a day per sender', async () => {
    const db = testDb()
    expect(await acceptFeedback(db, note({ text: '  too short ' }), NOW)).toBe('short')
    expect(await acceptFeedback(db, note({ text: 'x'.repeat(FEEDBACK_MAX + 1) }), NOW)).toBe('long')
    for (let i = 0; i < FEEDBACK_DAILY_LIMIT; i += 1) {
      expect(await acceptFeedback(db, note(), NOW + i)).toBeNull()
    }
    expect(await acceptFeedback(db, note(), NOW + 10)).toBe('limit')
    expect(await acceptFeedback(db, note({ sender: 'discord:42', source: 'bot' }), NOW)).toBeNull()
    // A day on, the sender may send again.
    expect(await acceptFeedback(db, note(), NOW + DAY + 10)).toBeNull()
  })
})

describe('sweepFeedback', () => {
  it('emails each waiting note once with no name on it, then drops its text', async () => {
    const db = testDb()
    await acceptFeedback(db, note(), NOW)
    await acceptFeedback(db, note({ kind: 'suggestion', text: 'Add a dark theme please.' }), NOW)
    const box = mailbox()
    expect(await sweepFeedback(db, box.mail, { now: NOW + 1 })).toEqual({
      sent: 2,
      failed: 0,
      dropped: 0
    })
    expect(box.sent.map(m => [m.to, m.subject])).toEqual([
      ['feedback@salvageunion.io', 'Report: The Mule page lists no systems.'],
      ['feedback@salvageunion.io', 'Suggestion: Add a dark theme please.']
    ])
    expect(JSON.stringify(box.sent)).not.toContain('u-1')
    expect(rows(db)).toEqual([
      { id: 1, text: null, issue: 0, attempts: 0 },
      { id: 2, text: null, issue: 0, attempts: 0 }
    ])
    await sweepFeedback(db, box.mail, { now: NOW + 2 })
    expect(box.sent).toHaveLength(2)
  })

  it('without the binding sends nothing, and a refusal counts an attempt and waits', async () => {
    const db = testDb()
    await acceptFeedback(db, note(), NOW)
    expect((await sweepFeedback(db, undefined, { now: NOW })).sent).toBe(0)
    expect(await sweepFeedback(db, mailbox(false).mail, { now: NOW })).toMatchObject({ failed: 1 })
    expect(rows(db)).toEqual([
      { id: 1, text: 'The Mule page lists no systems.', issue: null, attempts: 1 }
    ])
  })

  it('never sends a note another sweep holds', async () => {
    const db = testDb()
    await acceptFeedback(db, note(), NOW)
    db.sqlite.query('update feedback set filing_since = ?1').run(NOW)
    const box = mailbox()
    await sweepFeedback(db, box.mail, { now: NOW + 60_000 })
    expect(box.sent).toHaveLength(0)
    await sweepFeedback(db, box.mail, { now: NOW + 16 * 60_000 })
    expect(box.sent).toHaveLength(1)
  })

  it('deletes a sent row a day old and a note a week unsent', async () => {
    const db = testDb()
    await acceptFeedback(db, note(), NOW)
    await sweepFeedback(db, mailbox().mail, { now: NOW })
    await acceptFeedback(db, note({ sender: 'user:u-2' }), NOW)
    expect((await sweepFeedback(db, undefined, { now: NOW + DAY + 1 })).dropped).toBe(1)
    expect((await sweepFeedback(db, undefined, { now: NOW + 7 * DAY + 1 })).dropped).toBe(1)
    expect(rows(db)).toEqual([])
  })

  it("an account's going takes its notes", async () => {
    const db = testDb()
    await acceptFeedback(db, note(), NOW)
    await acceptFeedback(db, note({ sender: 'discord:42', source: 'bot' }), NOW)
    await acceptFeedback(db, note({ sender: 'user:u-2' }), NOW)
    await dropFeedbackOf(db, ['user:u-1', 'discord:42'])
    expect(rows(db)).toHaveLength(1)
  })
})
