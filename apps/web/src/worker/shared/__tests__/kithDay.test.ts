import { describe, expect, it, spyOn } from 'bun:test'
import { missingOnKith, sayMissing } from '../kithDay'
import { testDb } from './d1'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 23, 4, 43)

describe('Campaigns missing on Kith.town, once a day', () => {
  it('counts only a Campaign that should be there', async () => {
    const db = testDb()
    db.sqlite.exec(`
      insert into kith_linked (discord_id, linked_at) values ('gm', ${NOW - 2 * DAY}), ('new', ${NOW - 60_000});
      insert into games (game_id, name, updated_at) values
        ('lost', 'A', 1), ('linked', 'B', 1), ('off', 'C', 1),
        ('adopted', 'G', 1), ('before', 'E', 1), ('just-linked', 'F', 1);
      insert into memberships (game_id, discord_id, mediator) values
        ('lost', 'gm', 1), ('linked', 'gm', 1), ('off', 'gm', 1), ('adopted', 'gm', 1),
        ('before', 'nobody', 1), ('before', 'gm', 0), ('just-linked', 'new', 1);
      insert into kith_links (game_id, kith_campaign_id, linked_at) values ('linked', 'k-1', 1);
      insert into kith_adoptions (game_id, kith_campaign_id, discord_id, adopted_at)
        values ('adopted', 'k-2', 'gm', 1);
      insert into kith_unlinked (game_id, unlinked_at) values ('off', 1);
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
        insert into kith_linked (discord_id, linked_at) values ('gm', 1);
        insert into games (game_id, name, updated_at) values ('lost', 'A', 1);
        insert into memberships (game_id, discord_id, mediator) values ('lost', 'gm', 1);`)
      await sayMissing(db, NOW)
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
  })
})
