import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test'
import { emptyRoom } from '../../rooms/game/__tests__/harness'
import { SITTING_GAP_MS, sittings } from '../../rooms/game/sitting'
import { GM, linked, person, RAE } from '../shared/__tests__/kithed'
import { Sittings } from '../sittings'

/** What a room's record says of when the group played, and Kith.town hearing it. */

const MIN = 60_000
const HOUR = 60 * MIN
const START = Date.UTC(2027, 0, 1, 19)

type Line = [who: string | null, minute: number, kind?: string]

function record(lines: Line[]) {
  const { room } = emptyRoom()
  const add = (more: Line[]) => {
    for (const [who, minute, kind = 'roll'] of more)
      room.store.rows(
        'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
        `${who}-${minute}-${kind}`,
        kind === 'roll' ? 'roll' : 'event',
        JSON.stringify({ kind }),
        'table',
        who,
        START + minute * MIN
      )
  }
  add(lines)
  return { store: room.store, add }
}

const evening: Line[] = [
  ['a', 0],
  ['b', 20, 'vitals'],
  ['a', 60, 'vitals'],
  ['c', 90],
  ['b', 120]
]

describe('a sitting', () => {
  const at = (minute: number) => START + minute * MIN
  const last = (lines: Line[], now = at(24 * 60)) =>
    sittings(record(lines).store, now, 0)[0] ?? null

  test('is two people playing for half an hour, and over once nobody has for a while', () => {
    expect(last(evening)).toMatchObject({ startedAt: at(0), endedAt: at(120) })
    expect(last(evening)?.who.sort()).toEqual(['a', 'b', 'c'])
    expect(last(evening, at(120) + SITTING_GAP_MS - 1)).toBeNull()
  })

  test('is not one player at their sheet, a quick look in, or people coming and going', () => {
    expect(last([0, 20, 40, 60].map(minute => ['a', minute] as Line))).toBeNull()
    expect(last(evening.map(([who, minute]) => [who, minute / 10]))).toBeNull()
    expect(last([...evening.slice(0, 2), ['a', 600], ['b', 1200]])).toBeNull()
    expect(last(evening.map(([who, minute]) => [who, minute, 'join']))).toBeNull()
    expect(
      last([
        ['a', 0],
        ['a', 20],
        ['a', 50],
        ['b', 60]
      ])
    ).toBeNull()
  })

  test('is the newest one, whatever came after it, and two weeks old at most', () => {
    expect(last([...evening, ['a', 1000]])).toMatchObject({ endedAt: at(120) })
    expect(last(evening, at(120) + 15 * 24 * HOUR)).toBeNull()
    expect(sittings(record(evening).store, at(24 * 60), at(120))).toEqual([])
  })
})

describe('telling Kith.town', () => {
  beforeEach(() => void setSystemTime(START + 2 * HOUR + SITTING_GAP_MS))
  afterEach(() => void setSystemTime())

  const played = (who = [GM.accountId, RAE.accountId]): Line[] =>
    evening.map(([, minute], i) => [who[i % 2] as string, minute])

  async function room(lines: Line[]) {
    const w = await linked([person(RAE.discordId)])
    const kept = new Map<string, unknown>()
    const state = { alarm: null as number | null }
    const { store, add } = record(lines)
    const storage = {
      get: async (key: string) => kept.get(key),
      put: async (key: string, value: unknown) => void kept.set(key, value),
      getAlarm: async () => state.alarm,
      setAlarm: async (at: number) => {
        state.alarm = at
      }
    }
    const sittings = new Sittings({
      storage: storage as never,
      store: () => store,
      gameId: () => w.gameId,
      env: () => ({ SHARED: w.db, KITH: w.kith.binding }) as never
    })
    const settled = () => new Promise(done => setTimeout(done, 0))
    return { ...w, sittings, state, add, settled }
  }

  test('once, with who played and when', async () => {
    const { sittings, kith } = await room(played())
    await sittings.tell()
    await sittings.tell()
    expect(kith.state.played).toHaveLength(1)
    expect(kith.state.played[0]).toMatchObject({
      startsAt: START / 1000,
      endsAt: START / 1000 + 7200
    })
    expect(kith.state.played[0]?.people).toHaveLength(2)
  })

  test('again in an hour while it is away', async () => {
    const { sittings, kith, state, settled } = await room(played())
    kith.state.up = false
    await sittings.tell()
    await settled()
    expect(state.alarm).toBe(Date.now() + HOUR)
    kith.state.up = true
    await sittings.tell()
    expect(kith.state.played).toHaveLength(1)
  })

  test('of each one it missed while it was away', async () => {
    const { sittings, kith, add } = await room(played())
    kith.state.up = false
    await sittings.tell()
    add(played().map(([who, minute]) => [who, minute + 24 * 60]))
    setSystemTime(START + 28 * HOUR)
    kith.state.up = true
    await sittings.tell()
    expect(kith.state.played.map(play => play.startsAt - START / 1000)).toEqual([0, 24 * 3600])
  })

  test('of the next, where Kith.town takes none of those in one', async () => {
    const { sittings, kith, add } = await room(played())
    await sittings.tell()
    add(played(['gone-1', 'gone-2']).map(([who, minute]) => [who, minute + 24 * 60]))
    add(played().map(([who, minute]) => [who, minute + 48 * 60]))
    setSystemTime(START + 52 * HOUR)
    await sittings.tell()
    expect(kith.state.played.map(play => play.startsAt - START / 1000)).toEqual([0, 48 * 3600])
  })

  test('not while they may be playing still: the alarm comes back', async () => {
    const { sittings, kith, state, add, settled } = await room(played())
    add([[RAE.accountId, 150]])
    await sittings.tell()
    await settled()
    expect(kith.state.played).toEqual([])
    expect(state.alarm).toBe(START + 150 * MIN + SITTING_GAP_MS)
  })

  test('nothing of a Campaign that isn’t there, until its first copy lands', async () => {
    const { sittings, kith, state, db, settled } = await room(played())
    const link = db.sqlite.query('select kith_campaign_id as id, link from kith_campaigns').get()
    db.sqlite.exec('update kith_campaigns set kith_campaign_id = null, link = null')
    await sittings.tell()
    await settled()
    expect([kith.state.played, state.alarm]).toEqual([[], null])
    const { id, link: was } = link as { id: string; link: string }
    db.sqlite.query('update kith_campaigns set kith_campaign_id = ?, link = ?').run(id, was)
    await sittings.copied()
    await settled()
    expect(state.alarm).toBe(Date.now() + MIN)
    await sittings.tell()
    expect(kith.state.played).toHaveLength(1)
  })
})
