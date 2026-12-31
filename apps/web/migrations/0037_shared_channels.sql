-- Campaigns may share a Discord channel (Jrvs, 2026-12-31), so a binding is a channel's and a
-- Campaign's, where a channel alone was the key. One channel still holds one solo play at most, and
-- none beside a Campaign's. SQLite cannot drop a primary key, so the table is made again, every row
-- as it was. Staging's trigger names it and would stop the rename: staging.sql, run after every
-- migration, makes that again.
-- contract: the table comes back in the same transaction under its own name with the same columns
-- and defaults, so every read and write of a deployed Worker runs on it as before.
drop trigger if exists staging_game;
create table channel_bindings_next (
  channel_id text not null,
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
  select channel_id, game_id, bound_by, channel_name, bound_at, category_id, guild_id, from_kith
  from channel_bindings;
drop table channel_bindings;
alter table channel_bindings_next rename to channel_bindings;
create unique index channel_bindings_channel on channel_bindings (channel_id, game_id);
create unique index channel_bindings_solo_channel on channel_bindings (channel_id) where game_id is null;
create unique index channel_bindings_game on channel_bindings (game_id, from_kith);
create unique index channel_bindings_solo on channel_bindings (bound_by) where game_id is null;
create index channel_bindings_category on channel_bindings (category_id);
create index channel_bindings_guild on channel_bindings (guild_id);
