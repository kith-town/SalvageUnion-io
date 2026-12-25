import { describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import { NATIVE_FETCH_GLOBALS } from '../../../test/env'
import { gameOfWikiPath, gameWikiPath } from '../../rooms/routes'
import { serveGameWiki } from '../gameWiki'
import { testDb } from '../shared/__tests__/d1'

/** `POST /__rooms/games/:id/wiki`: who may reach a Campaign's wiki. Made-up people throughout. */

const { Request } = NATIVE_FETCH_GLOBALS
const person = (id: string) => ({ discordId: id, person: `a-${id}`, accountId: `a-${id}` })
const GM = person('100000000000000001')
const PLAYER = person('100000000000000002')
const STRANGER = person('100000000000000004')

function world() {
  const db = testDb()
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Alone', 'Gale', 1);
    insert into memberships (game_id, discord_id, mediator) values
      ('g1', '${GM.person}', 1), ('g1', '${PLAYER.person}', 0), ('g2', '${GM.person}', 1);
    insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g1', 'k1', 1);
  `)
  const kith = fakeKith({ campaignId: 'k1', gm: GM.discordId, players: [PLAYER.discordId] })
  const ask = async (
    who: typeof GM | null,
    body: unknown,
    { game = 'g1', origin = 'https://salvageunion.io', method = 'POST' } = {}
  ) => {
    const res = await serveGameWiki(
      new Request(`https://salvageunion.io${gameWikiPath(game)}`, {
        method,
        headers: { origin, 'content-type': 'application/json' },
        ...(method === 'POST' ? { body: JSON.stringify(body) } : {})
      }),
      game,
      { SHARED: db as never, KITH: kith.binding },
      async () => who as never
    )
    return { status: res.status, said: await res.json().catch(() => null) }
  }
  return { ask, db }
}

const PAGE = { title: 'Rust Gate', kind: 'place', summary: 'A toll', body: '', pictureUrl: null }

describe('a Campaign’s wiki', () => {
  test('a player writes a page and the Mediator reads it', async () => {
    const { ask } = world()
    expect((await ask(PLAYER, { act: 'add', words: PAGE })).status).toBe(200)
    const { said } = await ask(GM, { act: 'list' })
    expect(said).toMatchObject({ wiki: { mayRun: true } })
    expect(JSON.stringify(said)).toContain('Rust Gate')
  })

  test('nobody signed out, outside the Campaign, or on another site’s page reaches it', async () => {
    const { ask, db } = world()
    expect((await ask(null, { act: 'list' })).status).toBe(401)
    expect((await ask(STRANGER, { act: 'list' })).status).toBe(404)
    expect((await ask(GM, { act: 'list' }, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await ask(GM, null, { method: 'GET' })).status).toBe(405)
    db.sqlite.exec(`insert into kith_away (kith_campaign_id, away_at) values ('k1', 1)`)
    expect((await ask(GM, { act: 'list' })).status).toBe(404)
  })

  test('a Campaign not on Kith.town has none', async () => {
    const { ask } = world()
    expect(await ask(GM, { act: 'list' }, { game: 'g2' })).toEqual({
      status: 200,
      said: { wiki: null }
    })
  })

  test('its path names the Game', () => {
    expect(gameOfWikiPath(gameWikiPath('g 1'))).toBe('g 1')
    expect(gameOfWikiPath('/__rooms/games/g1/socket')).toBeNull()
  })
})
