-- The Discord channel Kith.town last gave a Game (src/worker/shared/kithChannel.ts), so one
-- unbound here, or another picked by hand, stays so until Kith.town's channel changes.
-- `tried_id`: one that could not be bound yet, asked about again an hour after `tried_at`.
-- What another Kith campaign gave, linked before, counts for nothing. Gone with the Game.
create table kith_channels (
  game_id text primary key,
  kith_campaign_id text not null,
  channel_id text,
  tried_id text,
  tried_at integer
);
-- The channels bound so far as their Game was linked, which is when Kith's was: at once,
-- once the bot had answered (10 seconds at most), sooner than anybody picks one by hand.
insert into kith_channels (game_id, kith_campaign_id, channel_id)
  select l.game_id, l.kith_campaign_id, b.channel_id
  from kith_links l join channel_bindings b on b.game_id = l.game_id
  where b.bound_at between l.linked_at and l.linked_at + 12000;
