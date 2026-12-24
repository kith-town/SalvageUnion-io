-- A Campaign may have two Discord channels (docs/architecture/kith.md §3): the one its Mediator
-- binds by hand (`from_kith` 0), where dice rolls post and nothing else decides, and the one
-- Kith.town gives it (1), for its news. SQLite cannot drop `game_id`'s own uniqueness, so the
-- table is made again. Staging's trigger names it and would stop the rename: staging.sql, run
-- after every migration, makes that again.
-- contract: the table comes back in the same transaction under its own name with every column a
-- deployed Worker reads or writes; `from_kith` has a default, so its inserts still land.
drop trigger if exists staging_game;
create table channel_bindings_next (
  channel_id text primary key,
  game_id text,
  bound_by text not null,
  channel_name text,
  bound_at integer not null,
  category_id text,
  guild_id text,
  from_kith integer not null default 0
);
insert into channel_bindings_next
  (channel_id, game_id, bound_by, channel_name, bound_at, category_id, guild_id, from_kith)
  select b.channel_id, b.game_id, b.bound_by, b.channel_name, b.bound_at, b.category_id, b.guild_id,
    -- One bound before the Campaign was linked was bound by hand, and takes both.
    exists (select 1 from kith_channels k join kith_links l
      on l.game_id = k.game_id and l.kith_campaign_id = k.kith_campaign_id
      where k.game_id = b.game_id and k.channel_id = b.channel_id and b.bound_at >= l.linked_at)
  from channel_bindings b;
-- Kith.town's channel passed over for one picked by hand is given again, beside it.
delete from kith_channels where exists (select 1 from channel_bindings b
  where b.game_id = kith_channels.game_id and b.channel_id != kith_channels.channel_id);
drop table channel_bindings;
alter table channel_bindings_next rename to channel_bindings;
create unique index channel_bindings_game on channel_bindings (game_id, from_kith);
create unique index channel_bindings_solo on channel_bindings (bound_by) where game_id is null;
create index channel_bindings_category on channel_bindings (category_id);
create index channel_bindings_guild on channel_bindings (guild_id);
