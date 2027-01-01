import { describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import type { SafetyChange } from 'kithtown/kith/core'
import { CampaignRefusal } from 'kithtown/kith/worker'
import type { CallDeps } from '../gameCalls'
import { kithOf } from '../kithGames'
import { testDb } from './d1'

/** The Safety tab, which Kith.town keeps (kith.md §13): made-up people throughout. */

const named = (id: string) => ({ discordId: id, person: `a-${id}`, accountId: `a-${id}` })
const GM = named('100000000000000001')
const PLAYER = named('100000000000000002')
const LATE = named('100000000000000003')
const STRANGER = named('100000000000000004')

function world() {
  const db = testDb()
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Alone', 'Gale', 1);
    insert into memberships (game_id, person_id, mediator) values
      ('g1', '${GM.person}', 1), ('g1', '${PLAYER.person}', 0), ('g1', '${LATE.person}', 0), ('g2', '${GM.person}', 1);
    insert into kith_campaigns (id, kith_campaign_id, linked_at) values ('g1', 'k1', 1);
  `)
  const kith = fakeKith({ campaignId: 'k1', gm: GM.discordId, players: [PLAYER.discordId] })
  const deps = { db, kith: kith.binding, bot: undefined } as unknown as CallDeps
  const ask = (who: typeof GM, change: SafetyChange | null = null, gameId = 'g1') =>
    kithOf(deps).safety(who, gameId, change)
  return { ask, kith }
}

describe('a Campaign’s Safety tab', () => {
  test('a player adds a line the whole crew reads, and only the Mediator takes it off', async () => {
    const { ask } = world()
    const added = await ask(PLAYER, { act: 'add', kind: 'line', body: 'Spiders' })
    expect(added).toMatchObject({ runs: false, lines: [{ kind: 'line', body: 'Spiders' }] })
    const id = added?.lines[0]?.id ?? ''
    expect(await ask(PLAYER, { act: 'remove', id }).catch(e => e)).toBeInstanceOf(CampaignRefusal)
    expect(await ask(GM, { act: 'remove', id })).toMatchObject({ runs: true, lines: [] })
  })

  test('a suggestion has no name on it unless they chose one', async () => {
    const { ask, kith } = world()
    await ask(PLAYER, { act: 'suggest', body: 'More boats' } as SafetyChange)
    expect(kith.state.suggestions).toEqual([{ viewer: null, body: 'More boats' }])
  })

  test('a player Kith.town has never met is never told to sign in', async () => {
    const { ask, kith } = world()
    kith.binding.fetch = async () =>
      Response.json(
        { error: { code: 'unauthenticated', message: 'Sign in first.' } },
        { status: 401 }
      )
    expect((await ask(LATE).catch(e => e)).message).toContain('ask your Mediator')
  })

  test('nobody outside the Campaign has it, and nothing ill-formed is sent', async () => {
    const { ask, kith } = world()
    expect(await ask(STRANGER).catch(e => e)).toBeInstanceOf(CampaignRefusal)
    const empty = await ask(PLAYER, { act: 'add', kind: 'line', body: ' ' }).catch(e => e)
    expect(empty).toBeInstanceOf(CampaignRefusal)
    expect(kith.state.asks).toEqual([])
  })

  test('has none for a Campaign not on Kith.town, and says so when Kith.town is away', async () => {
    const { ask, kith } = world()
    expect(await ask(GM, null, 'g2')).toBeNull()
    kith.state.up = false
    expect((await ask(PLAYER).catch(e => e)).message).toContain('can’t be reached')
  })
})
