import { beforeEach, describe, expect, test } from 'bun:test'
import type { FakeKith } from 'kithtown/client/testing'
import { fakeKith } from 'kithtown/client/testing'
import { RoomRefusal } from '../../../rooms/refusal'
import type { SharedDb } from '../db'
import { beingMade, kithStart, START_REFUSALS, startOnKith } from '../kithStart'
import { testDb } from './d1'

/** Nobody starts a Campaign here without Kith.town (kith.md §12). */

const GM = { person: 'a-gm', discordId: '1' }
const OTHER = { person: 'a-other', discordId: '9' }

let db: SharedDb
let kith: FakeKith
/** The Games made. */
let made: string[]
let ids: number

beforeEach(() => {
  db = testDb()
  kith = fakeKith({ campaignId: 'salt', name: 'The Salt Road', gm: GM.discordId })
  made = []
  ids = 0
})

const deps = (over: object = {}) => ({ db, kith: kith.binding, ...over })
const link = (who = GM) => kithStart(deps(), who, { link: true })
const start = (campaignId?: string, who = GM, over: object = {}) =>
  startOnKith({ ...deps(over), newId: () => `g-${++ids}` }, who, campaignId, async gameId => {
    made.push(gameId)
    return gameId
  })
const refused = async (asked: Promise<unknown>) => {
  const error = await asked.then(
    () => null,
    (thrown: unknown) => thrown
  )
  expect(error).toBeInstanceOf(RoomRefusal)
  return (error as RoomRefusal).message
}

describe('kith.start', () => {
  test('says whether they are linked, and what they run there; looking links nothing', async () => {
    const tables = [{ campaignId: 'salt', name: 'The Salt Road' }]
    expect(await kithStart(deps(), GM, {})).toEqual({ linked: false, away: false, tables })
    expect(await kithStart(deps(), GM, {})).toMatchObject({ linked: false })
    expect(await link()).toEqual({ linked: true, away: false, tables })
    expect(await kithStart(deps(), GM, {})).toMatchObject({ linked: true })
    expect(await kithStart(deps(), OTHER, {})).toEqual({ linked: false, away: false, tables: [] })
  })

  test('a press while Kith.town is away links nobody', async () => {
    kith.state.up = false
    expect(await link()).toEqual({ linked: false, away: true, tables: [] })
    kith.state.up = true
    expect(await kithStart(deps(), GM, {})).toMatchObject({ linked: false, away: false })
  })

  test('links and starts nothing for an account Kith.town doesn’t have, or has deleted', async () => {
    const gone = {
      kith: { fetch: async () => Response.json({ error: { code: 'forbidden' } }, { status: 403 }) }
    }
    const asked = kithStart(deps(gone), GM, { link: true })
    expect(await refused(asked)).toBe(START_REFUSALS.unknown)
    expect(await kithStart(deps(), GM, {})).toMatchObject({ linked: false })
    // Deleted since they linked.
    await link()
    expect(await refused(start(undefined, GM, gone))).toBe(START_REFUSALS.unknown)
    expect(made).toEqual([])
  })

  test('with no Kith.town beside it (a test build), there is nothing to ask', async () => {
    expect(await kithStart({ db }, GM, {})).toEqual({ linked: true, away: false, tables: [] })
  })
})

describe('making a Campaign', () => {
  test('is refused before they link, and while Kith.town is away', async () => {
    expect(await refused(start())).toBe(START_REFUSALS.notLinked)
    await link()
    kith.state.up = false
    expect(await refused(start())).toBe(START_REFUSALS.away)
    expect(made).toEqual([])
    kith.state.up = true
    expect(await start()).toBe('g-1')
    // A new one: its Kith.town side is asked for after the answer (`setUpAfter`).
    expect(kith.state.asked).toEqual([])
  })

  test('one Kith.town asks for needs neither', async () => {
    kith.state.up = false
    expect(await start(undefined, GM, { fromKith: true })).toBe('g-1')
  })

  test('on a campaign they picked, Kith.town has it before this answers', async () => {
    await link()
    expect(await start('salt')).toBe('g-1')
    expect(kith.state.asked).toEqual([
      {
        viewer: '1',
        body: { siteCampaignId: 'g-1', name: 'The Salt Road', campaignId: 'salt' }
      }
    ])
    // Made, but not listed yet: Kith is still told to ask again.
    expect(await beingMade(db, 'g-1')).toBe(true)
  })

  test('a campaign that isn’t theirs to pick makes nothing', async () => {
    await link(OTHER)
    expect(await refused(start('salt', OTHER))).toBe(START_REFUSALS.notFree)
    expect(made).toEqual([])
  })

  /** Kith answers the list, then `status` to the first `times` picks. */
  const picksAnswer = (status: number, times: number) => {
    let left = times
    return {
      fetch: async (request: Request) => {
        if (request.method === 'POST' && left > 0) {
          left--
          return Response.json({ error: { code: 'x', message: 'No.' } }, { status })
        }
        return kith.binding.fetch(request)
      }
    }
  }

  test('a pick Kith.town won’t take after all makes nothing', async () => {
    await link()
    const said = await refused(start('salt', GM, { kith: picksAnswer(409, 9) }))
    expect(said).toBe(START_REFUSALS.notFree)
    expect(made).toEqual([])
  })

  test('a stumble is asked again, and a second one makes nothing, but may be tried again', async () => {
    await link()
    expect(await refused(start('salt', GM, { kith: picksAnswer(503, 2) }))).toBe(
      START_REFUSALS.unsure
    )
    expect(made).toEqual([])
    // Noted all the same, so Kith offers it no more, and knows it by the first id.
    kith.state.free = false
    expect(await kithStart(deps(), GM, {})).toMatchObject({ tables: [{ campaignId: 'salt' }] })
    expect(await kithStart(deps(), OTHER, {})).toMatchObject({ tables: [] })
    // Only until Kith offers it again itself, if it still would.
    await db.prepare('update kith_picks set picked_at = picked_at - 10000000').run()
    expect(await kithStart(deps(), GM, {})).toMatchObject({ tables: [] })
    await db.prepare('update kith_picks set picked_at = picked_at + 10000000').run()
    await start('salt', GM, {
      kith: {
        fetch: async (request: Request) =>
          request.method === 'POST'
            ? Response.json({ campaignId: 'salt' })
            : kith.binding.fetch(request)
      }
    })
    expect(made).toEqual(['g-1'])
  })

  test('one stumble alone is no matter', async () => {
    await link()
    expect(await start('salt', GM, { kith: picksAnswer(503, 1) })).toBe('g-1')
  })

  test('Kith.town asking for the link before the Game is there is told to ask again, for a moment', async () => {
    await link()
    await refused(start('salt', GM, { kith: picksAnswer(503, 2) }))
    const now = Date.now()
    expect(await beingMade(db, 'g-1', now)).toBe(true)
    // Never made: Kith is told so, and the pick is free again.
    expect(await beingMade(db, 'g-1', now + 3 * 60_000)).toBe(false)
    expect(await beingMade(db, 'g-2', now)).toBe(false)
    await db
      .prepare("insert into games (game_id, name, updated_at) values ('g-1', 'Salt', 1)")
      .run()
    expect(await beingMade(db, 'g-1', now)).toBe(false)
  })
})
