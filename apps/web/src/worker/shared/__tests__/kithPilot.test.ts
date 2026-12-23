import { describe, expect, test } from 'bun:test'
import { fakeKith } from 'kithtown/client/testing'
import type { PilotShown } from '../kithPilot'
import { tellPilot } from '../kithPilot'
import { testDb } from './d1'

/** A player's pilot on their Kith.town seat (kith.md §3.4): made-up people throughout. */

const GM = '100000000000000001'
const ROSA = '100000000000000002'
const BRICK: PilotShown = { name: 'Brick', sheetUrl: null }
const OFF = { name: null, sheetUrl: null }

function world() {
  const db = testDb()
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Alone', 'Gale', 1);
    insert into memberships (game_id, discord_id, mediator) values
      ('g1', '${GM}', 1), ('g1', '${ROSA}', 0), ('g2', '${GM}', 1), ('g2', '${ROSA}', 0);
    insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g1', 'k1', 1);
  `)
  const kith = fakeKith({ campaignId: 'k1', gm: GM, players: [ROSA] })
  const tell = (shown: PilotShown | null, gameId = 'g1', person = ROSA) =>
    tellPilot({ db, kith: kith.binding, linked: async () => {} }, { gameId, person }, shown)
  const linkBoth = () =>
    db.sqlite.exec(
      "insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g2', 'k1', 2)"
    )
  return { db, kith, tell, linkBoth, sent: () => kith.state.characters.map(c => c.body) }
}

describe('a player’s pilot on Kith.town', () => {
  test('goes on their seat, and comes off when they play none', async () => {
    const { tell, sent, kith } = world()
    expect(await tell(BRICK)).toBe(true)
    expect(kith.state.characters[0]?.viewer).toBe(ROSA)
    expect(await tell(null)).toBe(true)
    expect(sent()).toEqual([BRICK, OFF])
  })

  test('nothing is said of a Campaign that isn’t linked, and Kith.town away is no answer', async () => {
    const { tell, sent, kith } = world()
    expect(await tell(BRICK, 'g2')).toBe(true)
    kith.state.up = false
    expect(await tell(BRICK)).toBe(false)
    expect(sent()).toEqual([])
  })

  test('of two Campaigns linked to one, only the one Kith seats its players in speaks', async () => {
    const { db, tell, sent, linkBoth } = world()
    linkBoth()
    // By hand, both: one she plays nobody in leaves the other's pilot on.
    expect(await tell(BRICK)).toBe(true)
    expect(await tell(null, 'g2')).toBe(true)
    expect(sent()).toEqual([BRICK])
    db.sqlite.exec(
      `insert into kith_provisions (kith_campaign_id, game_id, discord_id, made_at) values ('k1', 'g2', '${GM}', 1)`
    )
    expect(await tell(null)).toBe(true)
    expect(await tell(BRICK, 'g2')).toBe(true)
    expect(sent()).toEqual([BRICK])
  })

  test('nobody Kith.town doesn’t know is named to it', async () => {
    const { tell, kith } = world()
    expect(await tell(BRICK, 'g1', 'account:only-here')).toBe(true)
    expect(kith.state.characters).toEqual([])
  })

  test('a GM there has no seat for one, and nothing is left to say', async () => {
    const { tell, kith } = world()
    expect(await tell(BRICK, 'g1', GM)).toBe(true)
    expect(kith.state.characters).toEqual([])
  })
})
