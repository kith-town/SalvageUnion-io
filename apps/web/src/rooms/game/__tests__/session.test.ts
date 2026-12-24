import { describe, expect, test } from 'bun:test'
import { runAct } from '../acts'
import { noteDiscordMissed } from '../discordMissed'
import { SESSION_ENDS_IDLE_MS } from '../session'
import { AT, CREATOR, MEDIATOR, PLAYER, STRANGER, table } from './harness'

describe('the group session', () => {
  test('the Mediator starts it once and ends it; every member reads it', () => {
    const { room } = table()
    expect(room.session.session(PLAYER)).toEqual({ live: false, startedAt: null })
    expect(room.session.start(MEDIATOR, AT)).toBe(true)
    // A second press while it runs starts nothing.
    expect(room.session.start(MEDIATOR, AT + 1)).toBe(false)
    expect(room.session.session(PLAYER)).toEqual({ live: true, startedAt: AT })
    expect(room.session.session(STRANGER)).toEqual({ live: false, startedAt: null })
    room.session.end(MEDIATOR)
    room.session.end(MEDIATOR)
    expect(room.session.session(PLAYER).live).toBe(false)
  })

  test('only the table runner starts or ends it', () => {
    const { room } = table()
    expect(() => room.session.start(PLAYER, AT)).toThrow()
    expect(() => room.session.start(CREATOR, AT)).toThrow()
    room.session.start(MEDIATOR, AT)
    expect(() => room.session.end(PLAYER)).toThrow()
    expect(room.session.session(PLAYER).live).toBe(true)
  })

  test('with nobody mediating, the Organiser runs it', () => {
    const { room } = table('g2', { mediator: false })
    expect(room.session.start(CREATOR, AT)).toBe(true)
    expect(room.session.session(PLAYER).live).toBe(true)
  })

  test('ending it marks the plan the table played, by the day the Mediator says (r8 B8)', () => {
    const { room, gameId } = table()
    const sessions = [
      { id: 's1', date: '2026-11-23', note: '' },
      { id: 's2', date: '2026-11-30', note: '' }
    ]
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    room.session.start(MEDIATOR, AT)
    const end = runAct({ room, actor: MEDIATOR, gameId, at: AT + 1 }, 'session.end', {
      day: '2026-11-23'
    })
    expect(end.ok).toBe(true)
    expect(room.plan.read(MEDIATOR).sessions.map(s => s.played)).toEqual(['2026-11-23', undefined])
    expect(room.plan.sessionDays('2026-11-22')).toEqual(['2026-11-30'])
    // A second End, with no session live, marks nothing more.
    runAct({ room, actor: MEDIATOR, gameId, at: AT + 2 }, 'session.end', { day: '2026-11-30' })
    expect(room.plan.read(MEDIATOR).sessions[1]?.played).toBeUndefined()
  })

  test('a plan added for next time is not played by the same evening, started again', () => {
    const { room, gameId } = table()
    const HOUR = 60 * 60 * 1000
    const s1 = { id: 's1', note: '' }
    const s2 = { id: 's2', note: '' }
    const plan = (sessions: (typeof s1)[]) =>
      room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    const end = (at: number, day: string) =>
      runAct({ room, actor: MEDIATOR, gameId, at }, 'session.end', { day })
    const played = () => room.plan.read(MEDIATOR).sessions.map(s => s.played)
    plan([s1])
    room.session.start(MEDIATOR, AT)
    end(AT + HOUR, '2026-11-23')
    plan([s1, s2])
    // Started again at once, played long, and ended by hand the next morning.
    room.session.start(MEDIATOR, AT + HOUR)
    room.log.broadcast(MEDIATOR, 'Still going', AT + 5 * HOUR)
    end(AT + 14 * HOUR, '2026-11-24')
    expect(played()).toEqual(['2026-11-23', undefined])
    // The next evening is the next session.
    room.session.start(MEDIATOR, AT + 24 * HOUR)
    end(AT + 26 * HOUR, '2026-11-24')
    expect(played()).toEqual(['2026-11-23', '2026-11-24'])
  })

  test('a trial start with no plan yet takes nothing from the evening after it', () => {
    const { room, gameId } = table()
    const HOUR = 60 * 60 * 1000
    const end = (at: number) =>
      runAct({ room, actor: MEDIATOR, gameId, at }, 'session.end', { day: '2026-11-23' })
    room.session.start(MEDIATOR, AT)
    end(AT + 1)
    const sessions = [{ id: 's1', note: '' }]
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT + 2)
    room.session.start(MEDIATOR, AT + HOUR)
    end(AT + 9 * HOUR)
    expect(room.plan.read(MEDIATOR).sessions[0]?.played).toBe('2026-11-23')
    // A quiet evening ended late, then started again: the plan added for next time stays.
    sessions.push({ id: 's2', note: '' })
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT + 9 * HOUR)
    room.session.start(MEDIATOR, AT + 9 * HOUR + HOUR / 6)
    end(AT + 9 * HOUR + HOUR / 6 + 1)
    expect(room.plan.read(MEDIATOR).sessions[1]?.played).toBeUndefined()
  })

  test('a message between games, its session ended at once, plays no plan; an evening it opened does', () => {
    const { room, gameId } = table()
    const act = (
      at: number,
      name: 'changeLog.broadcast' | 'session.end',
      args: Record<string, unknown>
    ) => runAct({ room, actor: MEDIATOR, gameId, at }, name, args)
    const sessions = [{ id: 's1', note: '' }]
    room.plan.write(MEDIATOR, { schemaVersion: 1, notes: '', sessions }, AT)
    act(AT, 'changeLog.broadcast', { message: 'Running late this week' })
    act(AT + 1000, 'session.end', { day: '2026-11-23' })
    expect(room.plan.read(MEDIATOR).sessions[0]?.played).toBeUndefined()
    act(AT + 2000, 'changeLog.broadcast', { message: 'Starting now' })
    act(AT + 4 * 60 * 60 * 1000, 'session.end', { day: '2026-11-23' })
    expect(room.plan.read(MEDIATOR).sessions[0]?.played).toBe('2026-11-23')
  })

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
    const say = ({ room, gameId }: ReturnType<typeof table>) =>
      runAct({ room, actor: MEDIATOR, gameId, at: AT }, 'changeLog.broadcast', {
        message: 'Running late this week'
      })

    test('a message between games plays no plan, whether or not Discord got it', () => {
      expect(lapsed(t => say(t))).toBeUndefined()
      const missed = lapsed(t => {
        say(t)
        noteDiscordMissed(t.room, 'the channel is gone', AT + 1, true)
      })
      expect(missed).toBeUndefined()
    })

    test('nor does one with initiative left up, or a member who leaves', () => {
      const tidied = lapsed(t => {
        t.room.opposition.setInitiative(MEDIATOR, { round: 1, acted: [] }, AT - 1000)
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
        t.room.session.start(MEDIATOR, AT - 1)
        say(t)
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
    room.session.start(MEDIATOR, AT)
    room.log.broadcast(MEDIATOR, 'Back after the break', AT + 1000)
    // Inside the twelve hours, nothing ends.
    expect(room.endIdleSession(AT + 1000 + idle - 1)).toEqual([])
    expect(room.session.isLive()).toBe(true)
    const [line, ...rest] = room.endIdleSession(AT + 1000 + idle + 5)
    expect(rest).toEqual([])
    expect(line).toMatchObject({ kind: 'session', session: 'end', ts: AT + 1000 + idle })
    expect(line?.text).toContain('twelve hours')
    expect(room.session.session(PLAYER).live).toBe(false)
    expect(room.events.list(PLAYER).map(e => e.text)).toContain(line?.text ?? '')
    // Ended once: the next touch finds nothing to end.
    expect(room.endIdleSession(AT + 3 * idle)).toEqual([])
  })
})
