import { describe, expect, spyOn, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  RELAY_POST_ALERT_PATH,
  RELAY_POST_EVENTS_PATH,
  RELAY_POST_STOP_PATH
} from 'kithtown/bot/relay'
import { postStopSign, postTableAlert, postTableEvents, stopHeard, stopLinked } from '../stopSign'
import { testDb } from './d1'

function bound() {
  const db = testDb()
  db.sqlite
    .query(
      `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
       values ('c-1', 'g-1', 'd-med', 'table', 0)`
    )
    .run()
  return db
}

/** A bot relay that answers `answer`, recording each request. */
function relay(answer: () => Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const BOT = {
    fetch: async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return answer()
    }
  }
  return { calls, BOT }
}

const ok = () => Promise.resolve(Response.json({ ok: true, messageId: 'm1' }))

describe('posting the Stop Sign', () => {
  test('asks the bot to post in the Campaign’s bound channel, over its binding', async () => {
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: bound(), BOT }, 'g-1')
    expect(calls).toHaveLength(1)
    expect(new URL(calls[0]?.url ?? '').pathname).toBe(RELAY_POST_STOP_PATH)
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ channelId: 'c-1' })
  })

  test('posts in the channel Kith.town gave the Campaign, before the one bound by hand', async () => {
    const db = bound()
    db.sqlite.exec(`insert into channel_bindings (channel_id, game_id, bound_by, bound_at, from_kith)
      values ('c-kith', 'g-1', 'd-med', 1, 1)`)
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: db, BOT }, 'g-1')
    expect(calls.map(c => JSON.parse(String(c.init?.body)))).toEqual([{ channelId: 'c-kith' }])
  })

  test('on staging every Campaign counts as bound (staging.sql), each to an id of its own', async () => {
    const db = testDb()
    const staging = readFileSync(join(import.meta.dir, '../../../../staging.sql'), 'utf8')
    // Every deploy runs it again.
    db.sqlite.exec(staging)
    db.sqlite.exec(staging)
    db.sqlite.exec(`insert into games (game_id, name, mediated_by, updated_at)
      values ('g-1', 'One', 'd-med', 0), ('g-2', 'Two', null, 0)`)
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: db, BOT }, 'g-1')
    await postStopSign({ SHARED: db, BOT }, 'g-2')
    const channels = calls.map(
      c => (JSON.parse(String(c.init?.body)) as { channelId: string }).channelId
    )
    expect(channels).toHaveLength(2)
    for (const id of channels) expect(id).toMatch(/^\d{17}$/)
    expect(new Set(channels).size).toBe(2)
  })

  test('posts nothing for an unbound Campaign or a Worker without the binding', async () => {
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: bound(), BOT }, 'g-2')
    const errors = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await postStopSign({ SHARED: bound() }, 'g-1')
    } finally {
      errors.mockRestore()
    }
    expect(calls).toEqual([])
  })

  test('an unbound Campaign falls back to a table runner’s own channel, never the shower’s', async () => {
    const db = bound()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-player', null, 'd-player', 'mine', 0), ('c-med', null, 'd-med', 'haven', 0)`
      )
      .run()
    const { calls, BOT } = relay(ok)
    await postStopSign({ SHARED: db, BOT }, 'g-2')
    await postStopSign({ SHARED: db, BOT }, 'g-2', ['d-nobody', 'd-med'])
    await postStopSign({ SHARED: db, BOT }, 'g-1', ['d-med'])
    expect(calls.map(c => JSON.parse(String(c.init?.body)))).toEqual([
      { channelId: 'c-med' },
      { channelId: 'c-1' }
    ])
  })

  test('a channel that cannot be looked up is a miss, not no channel', async () => {
    const error = spyOn(console, 'error').mockImplementation(() => undefined)
    const { calls, BOT } = relay(ok)
    const SHARED = {
      prepare: () => {
        throw new Error('D1 is down')
      }
    } as unknown as ReturnType<typeof bound>
    try {
      expect(await postStopSign({ SHARED, BOT }, 'g-1')).toMatchObject({ again: true })
      expect(calls).toHaveLength(0)
    } finally {
      error.mockRestore()
    }
  })

  test('a refusal or an unreachable bot is logged, and answered with why', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const refused = relay(() =>
        Promise.resolve(Response.json({ ok: false, status: 403, message: 'no' }, { status: 502 }))
      )
      expect(await postStopSign({ SHARED: bound(), BOT: refused.BOT }, 'g-1')).toEqual({
        missed: 'no',
        again: false
      })
      const down = relay(() => Promise.reject(new Error('offline')))
      expect(await postStopSign({ SHARED: bound(), BOT: down.BOT }, 'g-1')).toMatchObject({
        again: true
      })
      const garbled = relay(() => Promise.resolve(new Response('not json')))
      await postStopSign({ SHARED: bound(), BOT: garbled.BOT }, 'g-1')
      expect(refused.calls.length + down.calls.length + garbled.calls.length).toBe(3)
      expect(warn).toHaveBeenCalledTimes(3)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('posting the table’s events', () => {
  const heat = 'Heat 3'
  const lifted = 'The Stop Sign is lifted. Play resumes.'
  const lines = [heat, lifted]

  test('every line goes to the Campaign’s own channel', async () => {
    const { calls, BOT } = relay(ok)
    expect(await postTableEvents({ SHARED: bound(), BOT }, 'g-1', lines, ['d-med'])).toBe('landed')
    expect(new URL(calls[0]?.url ?? '').pathname).toBe(RELAY_POST_EVENTS_PATH)
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      channelId: 'c-1',
      lines
    })
  })

  test('with none bound, only the Stop Sign’s follow it to a runner’s own channel', async () => {
    const db = bound()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-med', null, 'd-med', 'haven', 0)`
      )
      .run()
    const { calls, BOT } = relay(ok)
    expect(await postTableEvents({ SHARED: db, BOT }, 'g-2', [lifted], ['d-med'])).toBe('landed')
    expect(await postTableEvents({ SHARED: db, BOT }, 'g-2', [heat])).toBe('none')
    expect(calls.map(c => JSON.parse(String(c.init?.body)))).toEqual([
      { channelId: 'c-med', lines: [lifted] }
    ])
  })
})

describe('posting the Mediator’s alert', () => {
  test('asks the bot to post its words in the table’s channel, or a runner’s own', async () => {
    const db = bound()
    db.sqlite
      .query(
        `insert into channel_bindings (channel_id, game_id, bound_by, channel_name, bound_at)
         values ('c-med', null, 'd-med', 'haven', 0)`
      )
      .run()
    const { calls, BOT } = relay(ok)
    await postTableAlert({ SHARED: db, BOT }, 'g-1', 'Dust storm')
    await postTableAlert({ SHARED: db, BOT }, 'g-2', 'Dust storm', ['d-med'])
    await postTableAlert({ SHARED: db, BOT }, 'g-2', 'Dust storm')
    expect(calls.map(c => new URL(c.url).pathname)).toEqual([
      RELAY_POST_ALERT_PATH,
      RELAY_POST_ALERT_PATH
    ])
    expect(calls.map(c => JSON.parse(String(c.init?.body)))).toEqual([
      { channelId: 'c-1', message: 'Dust storm' },
      { channelId: 'c-med', message: 'Dust storm' }
    ])
  })
})

describe('Kith.town’s word on a Stop Sign', () => {
  const linked = () => {
    const db = testDb()
    db.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g-1', 'c1', 0)"
    )
    return db
  }
  const up = [
    {
      id: 'k1',
      person: { discordId: '2'.repeat(17) },
      name: 'Rook',
      gm: { discordId: '3'.repeat(17) }
    }
  ]

  test('says which campaigns are played here', async () => {
    const db = linked()
    expect(await stopLinked(db, { kithCampaignId: 'c1' })).toBe(true)
    expect(await stopLinked(db, { kithCampaignId: 'c2' })).toBe(false)
    expect(await stopLinked(db, null)).toBe(false)
  })

  test('reaches each Campaign’s room with its people as they are named here', async () => {
    const heard: unknown[] = []
    const deps = {
      db: linked(),
      person: async (names: readonly string[]) =>
        names[0] === '2'.repeat(17) ? { person: 'a-2' } : null,
      game: (gameId: string) => ({
        hearStop: async (told: object) => {
          heard.push({ gameId, ...told })
          return ['k1']
        }
      })
    }
    expect(await stopHeard({ kithCampaignId: 'c1', rev: 4, up }, deps)).toEqual({
      ok: true,
      lifted: ['k1']
    })
    expect(heard).toEqual([
      { gameId: 'g-1', rev: 4, up: [{ id: 'k1', name: 'Rook', account: 'a-2', gm: null }] }
    ])
    await expect(stopHeard({ kithCampaignId: 'c1' }, deps)).rejects.toThrow('not a Stop Sign')
  })
})
