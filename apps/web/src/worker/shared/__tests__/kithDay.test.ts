import { describe, expect, it, spyOn } from 'bun:test'
import { catchUp, missingOnKith, sayMissing } from '../kithDay'
import { testDb } from './d1'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 23, 4, 43)

describe('Campaigns missing on Kith.town, once a day', () => {
  it('counts only a Campaign that should be there', async () => {
    const db = testDb()
    db.sqlite.exec(`
      insert into accounts (account_id, created_at, updated_at) values ('gm', 1, 1), ('new', 1, 1);
      insert into kith_members (account_id, linked_at) values ('gm', ${NOW - 2 * DAY}), ('new', ${NOW - 60_000});
      insert into games (game_id, name, updated_at) values
        ('lost', 'A', 1), ('linked', 'B', 1), ('off', 'C', 1),
        ('adopted', 'G', 1), ('before', 'E', 1), ('just-linked', 'F', 1);
      insert into memberships (game_id, discord_id, mediator) values
        ('lost', 'gm', 1), ('linked', 'gm', 1), ('off', 'gm', 1), ('adopted', 'gm', 1),
        ('before', 'nobody', 1), ('before', 'gm', 0), ('just-linked', 'new', 1);
      insert into kith_campaigns (id, kith_campaign_id, linked_at) values ('linked', 'k-1', 1);
      insert into kith_campaigns (id, let_alone) values ('adopted', 1);
      insert into kith_campaigns (id, taken_off) values ('off', '');
    `)
    expect(await missingOnKith(db, NOW)).toBe(1)
  })

  it('is an error only when something is missing', async () => {
    const error = spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const db = testDb()
      await sayMissing(db, NOW)
      expect(error).not.toHaveBeenCalled()
      db.sqlite.exec(`
        insert into accounts (account_id, created_at, updated_at) values ('gm', 1, 1);
        insert into kith_members (account_id, linked_at) values ('gm', 1);
        insert into games (game_id, name, updated_at) values ('lost', 'A', 1);
        insert into memberships (game_id, discord_id, mediator) values ('lost', 'gm', 1);`)
      await sayMissing(db, NOW)
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })
})

describe('what an older Worker saved after the move to kith_campaigns', () => {
  it('is copied across, and never over what stands here', async () => {
    const db = testDb()
    db.sqlite.exec(`
      insert into accounts (account_id, created_at, updated_at) values ('gm', 1, 1);
      insert into kith_linked (discord_id, linked_at) values ('gm', 2), ('gone', 2);
      insert into games (game_id, name, updated_at) values ('late', 'A', 1), ('let-go', 'B', 1);
      insert into kith_links (game_id, kith_campaign_id, linked_at) values
        ('late', 'k-1', 3), ('let-go', 'k-2', 3), ('ended', 'k-3', 3);
      insert into kith_campaigns (id, let_alone) values ('let-go', 1);
    `)
    await catchUp(db)
    await catchUp(db)
    expect(
      db.sqlite.query('select id, kith_campaign_id from kith_campaigns order by id').values()
    ).toEqual([
      ['late', 'k-1'],
      ['let-go', null]
    ])
    expect(db.sqlite.query('select * from kith_members').values()).toEqual([['gm', 2]])
  })
})
