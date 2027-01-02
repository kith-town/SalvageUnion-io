import { describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import { NATIVE_FETCH_GLOBALS } from '../../../test/env'
import type { GmEdited } from '../../rooms/game/gmEdited'
import { WAITING_PATH } from '../../rooms/routes'
import { testDb } from '../shared/__tests__/d1'
import { serveWaiting } from '../waiting'

/** `GET /__rooms/waiting`: what the header counts. Made-up people throughout. */

const { Request } = NATIVE_FETCH_GLOBALS
const person = (id: string) => ({ discordId: id, person: `p-${id}`, accountId: `a-${id}` })
const GM = person('100000000000000001')
const PLAYER = person('100000000000000002')

const ITEM = {
  id: 'i1',
  title: 'Are you coming to Session 4?',
  campaign: 'Rust',
  at: 5,
  url: 'https://kith.town/inbox/#i1'
}

function world(edits: Record<string, () => Promise<GmEdited[]>>) {
  const db = testDb()
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Ash', 'Gale', 1);
    insert into memberships (game_id, person_id, mediator) values
      ('g1', '${GM.person}', 1), ('g1', '${PLAYER.person}', 0),
      ('g2', '${GM.person}', 1), ('g2', '${PLAYER.person}', 0);
  `)
  const kith = fakeKith({ campaignId: 'k1', gm: GM.discordId, players: [PLAYER.discordId] })
  kith.state.waiting.set(PLAYER.discordId, [ITEM])
  const ask = async (who: typeof GM | null, method = 'GET') => {
    const res = await serveWaiting(
      new Request(`https://salvageunion.io${WAITING_PATH}`, { method }),
      { SHARED: db as never },
      async () => who as never,
      {
        db: db as never,
        game: (gameId: string) => ({ gmEdited: edits[gameId] }) as never,
        account: () => ({}) as never,
        kith: kith.binding,
        bot: undefined,
        newId: () => crypto.randomUUID()
      }
    )
    return { status: res.status, said: await res.json().catch(() => null) }
  }
  return { ask }
}

describe('what waits on a player', () => {
  test('their Inbox on Kith.town and their edited sheets, newest first', async () => {
    const { ask } = world({
      g1: async () => [{ id: 'p1', kind: 'pilot', name: 'Razor', at: 10 }],
      g2: async () => [{ id: 'm 1', kind: 'mech', name: null, at: 20 }]
    })
    expect(await ask(PLAYER)).toEqual({
      status: 200,
      said: {
        account: PLAYER.accountId,
        items: [ITEM],
        edits: [
          { id: 'm 1', name: 'your Mech', at: 20, href: '/build/mechs/m%201' },
          { id: 'p1', name: 'Razor', at: 10, href: '/build/pilots/p1' }
        ]
      }
    })
    // The Mediator's own rooms are never asked: nobody edits their sheets for them.
    expect((await ask(GM)).said).toEqual({ account: GM.accountId, items: [], edits: [] })
  })

  test('a Campaign that doesn’t answer leaves the rest', async () => {
    const { ask } = world({
      g1: async () => [{ id: 'p1', kind: 'pilot', name: 'Razor', at: 10 }],
      g2: async () => Promise.reject(new Error('Durable Object reset'))
    })
    expect((await ask(PLAYER)).said).toMatchObject({ items: [ITEM], edits: [{ id: 'p1' }] })
  })

  test('nobody signed out, and only read', async () => {
    const { ask } = world({})
    expect((await ask(null)).status).toBe(401)
    expect((await ask(PLAYER, 'POST')).status).toBe(405)
  })
})
