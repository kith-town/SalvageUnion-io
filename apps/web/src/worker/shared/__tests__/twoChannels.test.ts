/** Migration 0029: bindings made before a Campaign could have two channels keep their place. */

import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const DIR = join(import.meta.dir, '../../../../migrations')
const read = (name: string) => readFileSync(join(DIR, name), 'utf8')

test('a channel Kith.town gave is marked its own; one picked by hand stays so, on staging too', () => {
  const db = new Database(':memory:')
  for (const name of readdirSync(DIR).sort()) {
    if (name.endsWith('.sql') && name < '0029') db.exec(read(name))
  }
  db.exec(read('../staging.sql'))
  db.exec(`
    insert into channel_bindings (channel_id, game_id, bound_by, bound_at)
      values ('c-hand', 'g-1', 'd-1', 1), ('c-kith', 'g-2', 'd-1', 9), ('c-solo', null, 'd-1', 1),
        ('c-both', 'g-3', 'd-1', 1);
    insert into kith_links (game_id, kith_campaign_id, linked_at)
      values ('g-1', 'k-1', 5), ('g-2', 'k-2', 5), ('g-3', 'k-3', 5);
    insert into kith_channels (game_id, kith_campaign_id, channel_id)
      values ('g-1', 'k-1', 'c-other'), ('g-2', 'k-2', 'c-kith'), ('g-3', 'k-3', 'c-both');`)
  db.exec(read('0029_two_channels.sql'))
  db.exec(read('../staging.sql'))
  expect(
    db.query('select channel_id, from_kith from channel_bindings order by channel_id').values()
  ).toEqual([
    ['c-both', 0],
    ['c-hand', 0],
    ['c-kith', 1],
    ['c-solo', 0]
  ])
  // One passed over for a hand-picked channel is given again.
  expect(db.query('select game_id from kith_channels order by game_id').values()).toEqual([
    ['g-2'],
    ['g-3']
  ])
})
