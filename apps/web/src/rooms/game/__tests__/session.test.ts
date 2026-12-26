import { describe, expect, test } from 'bun:test'
import { runAct } from '../acts'
import { noteDiscordMissed } from '../discordMissed'
import { SESSION_ENDS_IDLE_MS } from '../session'
import { AT, logged, MEDIATOR, PLAYER, startSession, table } from './harness'

describe('the group session', () => {
  describe('left to lapse', () => {
    const idle = SESSION_ENDS_IDLE_MS ?? 0
    const lapsed = (act: (t: ReturnType<typeof table>) => void) => {
      const t = table()
      const sessions = [{ id: 's1', note: '' }]
      t.room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
      act(t)
      expect(t.room.endIdleSession(AT + 2 * idle)).toHaveLength(1)
      return t.room.plan.read(MEDIATOR).sessions[0]?.played
    }
    /** A message to the table, which opened the session. */
    const say = ({ room }: ReturnType<typeof table>) => {
      startSession(room, AT)
      logged(room, 'sessionMessage', AT, 0)
      logged(room, 'alert', 'Running late this week', AT)
    }

    test('a message between games plays no plan, whether or not Discord got it', () => {
      expect(lapsed(t => say(t))).toBeUndefined()
      const missed = lapsed(t => {
        say(t)
        noteDiscordMissed(t.room, 'the channel is gone', AT + 1, true)
      })
      expect(missed).toBeUndefined()
    })

    test('nor does one a member leaves', () => {
      const tidied = lapsed(t => {
        say(t)
        t.room.store.rows(
          "insert into change_log (id, field, after, source, actor_id, ts) values ('l1', 'left', '{}', 'table', ?, ?)",
          MEDIATOR,
          AT + 1
        )
      })
      expect(tidied).toBeUndefined()
    })

    test('nor does one that a stop sign follows', () => {
      const stopped = lapsed(t => {
        say(t)
        runAct(
          { room: t.room, actor: PLAYER, gameId: t.gameId, at: AT + 1 },
          'safety.showStop',
          undefined
        )
      })
      expect(stopped).toBeUndefined()
    })

    test('a message that a roll follows does', () => {
      const played = lapsed(t => {
        say(t)
        t.room.store.rows(
          "insert into change_log (id, field, after, source, actor_id, ts) values ('r1', 'roll', '{}', 'table', ?, ?)",
          PLAYER,
          AT + 1
        )
      })
      expect(played).toBeDefined()
    })

    test('a message that an encounter follows does', () => {
      const played = lapsed(t => {
        say(t)
        t.room.store.rows(
          "insert into change_log (id, field, after, source, actor_id, ts) values ('e1', 'ran', '{}', 'table', ?, ?)",
          MEDIATOR,
          AT + 1
        )
      })
      expect(played).toBeDefined()
    })

    test('a session started by hand does, though the table rolled its own dice', () => {
      const played = lapsed(t => {
        startSession(t.room, AT - 1)
        logged(t.room, 'alert', 'Running late this week', AT)
      })
      expect(played).toBeDefined()
    })
  })

  test('an evening that ended past midnight leaves the next evening’s plan its own', () => {
    const { room } = table()
    const HOUR = 60 * 60 * 1000
    const sessions = [
      { id: 's1', note: '' },
      { id: 's2', note: '' }
    ]
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    room.plan.markPlayed('2026-11-28', { startedAt: AT, lastPlayed: AT + 5 * HOUR }, AT + 5 * HOUR)
    const next = AT + 24 * HOUR
    room.plan.markPlayed('2026-11-28', { startedAt: next, lastPlayed: next }, next + 3 * HOUR)
    expect(room.plan.read(MEDIATOR).sessions[1]?.played).toBe('2026-11-28')
  })

  test('two games in one day each play their plan, and a late End is yesterday’s', () => {
    const { room } = table()
    const HOUR = 60 * 60 * 1000
    const sessions = ['s1', 's2', 's3'].map(id => ({ id, note: '' }))
    const played = () => room.plan.read(MEDIATOR).sessions.map(s => s.played)
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    room.plan.markPlayed('2026-11-28', { startedAt: AT, lastPlayed: AT + 4 * HOUR }, AT + 4 * HOUR)
    const second = { startedAt: AT + 5 * HOUR, lastPlayed: AT + 11 * HOUR }
    // Played until the eleventh hour, ended by hand at the twenty-second.
    room.plan.markPlayed('2026-11-28', second, AT + 22 * HOUR)
    expect(played()).toEqual(['2026-11-28', '2026-11-28', undefined])
    const third = { startedAt: AT + 22 * HOUR + 1, lastPlayed: AT + 25 * HOUR }
    room.plan.markPlayed('2026-11-29', third, AT + 25 * HOUR)
    expect(played()).toEqual(['2026-11-28', '2026-11-28', '2026-11-29'])
  })

  test('a line dated by a clock that runs ahead does not hold the next plans back', () => {
    const { room } = table()
    const HOUR = 60 * 60 * 1000
    const sessions = [
      { id: 's1', note: '' },
      { id: 's2', note: '' }
    ]
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    room.plan.markPlayed('2026-11-23', { startedAt: AT, lastPlayed: AT + 9000 * HOUR }, AT + HOUR)
    const next = AT + 24 * HOUR
    room.plan.markPlayed('2026-11-24', { startedAt: next, lastPlayed: next }, next + HOUR)
    expect(room.plan.read(MEDIATOR).sessions[1]?.played).toBe('2026-11-24')
  })

  test('a session with no play for twelve hours ends itself, with a line for the table (r8 B12)', () => {
    const { room } = table()
    const idle = SESSION_ENDS_IDLE_MS ?? 0
    startSession(room, AT)
    logged(room, 'alert', 'Back after the break', AT + 1000)
    // Inside the twelve hours, nothing ends.
    expect(room.endIdleSession(AT + 1000 + idle - 1)).toEqual([])
    expect(room.session.played()).not.toBeNull()
    const [line, ...rest] = room.endIdleSession(AT + 1000 + idle + 5)
    expect(rest).toEqual([])
    expect(line).toMatchObject({ kind: 'session', session: 'end', ts: AT + 1000 + idle })
    expect(line?.text).toContain('twelve hours')
    expect(room.session.played()).toBeNull()
    expect(room.events.list(PLAYER).map(e => e.text)).toContain(line?.text ?? '')
    // Ended once: the next touch finds nothing to end.
    expect(room.endIdleSession(AT + 3 * idle)).toEqual([])
  })
})
