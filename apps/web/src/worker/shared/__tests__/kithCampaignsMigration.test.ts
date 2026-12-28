/** Migration 0035: what the old Kith.town tables hold is copied across, and stays in them. */

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dir, '../../../../migrations')
const read = (name: string) => readFileSync(join(DIR, name), 'utf8')
const OLD = [
  'kith_links',
  'kith_copies',
  'kith_unlinked',
  'kith_adoptions',
  'kith_provisions',
  'kith_channels',
  'kith_linked',
  'kith_picks',
  'kith_seat_removals'
]

test('every Campaign keeps its link, copy and channel, and no old row goes', () => {
  const db = new Database(':memory:')
  for (const name of readdirSync(DIR).sort())
    if (name.endsWith('.sql') && name < '0035') db.exec(read(name))
  db.exec(`
    insert into accounts (account_id, created_at, updated_at) values ('gm', 1, 1);
    insert into games (game_id, name, updated_at) values ('g-made', 'Made', 1);
    insert into kith_links (game_id, kith_campaign_id, linked_at) values
      ('g-linked', 'k-1', 5), ('g-moved', 'k-2', 6), ('g-bare', 'k-3', 7);
    insert into kith_copies (game_id, link, number, kith_campaign_id, copy, before, settled, taken_at,
        invite, waiting, let_go) values
      ('g-linked', 'l-1', 4, 'k-1', '{"n":4}', '{"n":3}', 4, 8, 'Code', '[{"person":"p"}]', null),
      ('g-moved', 'l-old', 2, 'k-old', '{"n":2}', null, 2, 8, null, '[]', null),
      ('g-let-go', 'l-3', 3, 'k-4', '{"n":3}', null, 3, 8, null, '[]', 'l-3');
    insert into kith_channels (game_id, kith_campaign_id, channel_id) values
      ('g-linked', 'k-1', 'c-1'), ('g-moved', 'k-old', 'c-2');
    insert into kith_adoptions (game_id, kith_campaign_id, discord_id, adopted_at) values
      ('g-linked', 'k-1', 'gm', 1), ('g-adopted', 'k-5', 'gm', 1);
    insert into kith_unlinked (game_id, unlinked_at) values ('g-off', 1);
    insert into kith_provisions (discord_id, kith_campaign_id, game_id, made_at, linked_at) values
      ('gm', 'k-6', 'g-made', 2, 3), ('gm', 'k-7', 'g-half', 2, null);
    insert into kith_linked (discord_id, linked_at) values ('gm', 9), ('gone', 9);
    insert into kith_picks (discord_id, kith_campaign_id, game_id, name, picked_at) values
      ('gm', 'k-8', 'g-picked', 'Salt', 4);
    insert into kith_seat_removals (game_id, discord_id, removed_at) values
      ('g-linked', '111111111111111111', 6);`)
  const rows = () => OLD.map(table => db.query(`select * from ${table} order by 1, 2`).all())
  const before = rows()
  db.exec(read('0035_kith_campaigns.sql'))
  expect(rows()).toEqual(before)

  const campaign = (id: string) => db.query('select * from kith_campaigns where id = ?').get(id)
  expect(campaign('g-linked')).toEqual({
    id: 'g-linked',
    kith_campaign_id: 'k-1',
    linked_at: 5,
    asked_id: null,
    let_alone: 0,
    taken_off: null,
    link: 'l-1',
    number: 4,
    copy: '{"n":4}',
    before: '{"n":3}',
    settled: 4,
    invite: 'Code',
    waiting: '[{"person":"p"}]',
    let_go: null,
    taken_at: 8,
    channel_id: 'c-1',
    channel_tried: null,
    channel_tried_at: null
  })
  // A copy of another campaign than the one it is linked to counts for nothing.
  expect(campaign('g-moved')).toMatchObject({
    kith_campaign_id: 'k-2',
    link: null,
    let_go: 'l-old',
    channel_id: null
  })
  expect(campaign('g-bare')).toMatchObject({ kith_campaign_id: 'k-3', link: null, let_alone: 0 })
  expect(campaign('g-let-go')).toMatchObject({
    kith_campaign_id: null,
    link: null,
    let_go: 'l-3',
    let_alone: 1
  })
  expect(campaign('g-adopted')).toMatchObject({ kith_campaign_id: null, let_alone: 1 })
  expect(campaign('g-off')).toMatchObject({ taken_off: '', let_alone: 0 })
  expect(campaign('g-made')).toMatchObject({ kith_campaign_id: null, let_alone: 1 })
  expect(campaign('g-half')).toBeNull()

  // Nobody whose account is gone.
  expect(db.query('select * from kith_members').values()).toEqual([['gm', 9]])
  expect(
    db
      .query(
        'select kith_campaign_id, site_campaign_id, name, made_at from kith_starts order by kith_campaign_id'
      )
      .values()
  ).toEqual([
    ['k-6', 'g-made', 'Made', 3],
    ['k-7', 'g-half', '', null],
    ['k-8', 'g-picked', 'Salt', null]
  ])
  expect(db.query('select * from kith_players_off').values()).toEqual([
    ['g-linked', '111111111111111111', 6]
  ])
})
