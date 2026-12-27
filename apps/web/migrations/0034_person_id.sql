-- These columns are called `discord_id` but have held account ids since everybody moved to them (0022).
-- Each gets its real name beside the old one: the Worker reads `person_id`, and writes without
-- naming the column. The old name goes once no Worker in production reads it.
-- Until then a read by `person_id` scans its table, 254 rows at most: no index is made for a few days' use.
-- `accounts.discord_id` keeps its name, and so does `kith_seat_removals.discord_id`, which holds
-- what Kith.town calls somebody.
alter table memberships add column person_id text generated always as (discord_id) virtual;
alter table account_totals add column person_id text generated always as (discord_id) virtual;
alter table kith_provisions add column person_id text generated always as (discord_id) virtual;
alter table kith_adoptions add column person_id text generated always as (discord_id) virtual;
alter table kith_linked add column person_id text generated always as (discord_id) virtual;
alter table kith_picks add column person_id text generated always as (discord_id) virtual;
