-- Kith.town's campaigns are kept the way every game site keeps them (`kithCampaigns` of
-- kithtown/kith/worker, src/worker/shared/kithGames.ts). Everything kept so far is copied across
-- below; the tables it was in stay as they were, read only by
-- `catchUp` (src/worker/shared/kithDay.ts). `kith_away` is this site's
-- already (0023).
--
-- The campaigns here that are kept on Kith.town (kithtown/kith/worker).
--
-- `id` is this site's own key for the campaign. `kith_campaign_id`: the one it is linked to, or
-- null. `asked_id`: the one Kith.town made for it, linked once its GM signs in there.
-- `let_alone`: Kith.town let it go, so it is not asked for from here again. `taken_off`: its GM
-- took it off Kith.town for good (the campaign it had there, or ''), and Kith.town is refused too.
--
-- The rest is Kith.town's copy, whole and numbered: a higher `number` replaces a lower one.
-- `link` is null without one, and `let_go` the last link it had, so a late copy links nothing.
-- `before` is the copy it replaced, to put one back by hand; `settled`, the last number written
-- into the campaign; `invite`, Kith.town's last code; `waiting`, its players with no account here.
-- `channel_id` is the Discord channel Kith.town last gave it, once bound, and `channel_tried` one
-- that could not be, asked about again an hour after `channel_tried_at`.
create table if not exists kith_campaigns (
  id text primary key,
  kith_campaign_id text,
  linked_at integer,
  asked_id text,
  let_alone integer not null default 0,
  taken_off text,
  link text,
  number integer not null default 0,
  copy text,
  before text,
  settled integer not null default 0,
  invite text,
  waiting text not null default '[]',
  let_go text,
  taken_at integer,
  channel_id text,
  channel_tried text,
  channel_tried_at integer
);
create index if not exists kith_campaigns_by_kith on kith_campaigns(kith_campaign_id);
create index if not exists kith_campaigns_by_invite on kith_campaigns(invite);

-- Kith.town's campaigns that are hidden, there and here, until whoever ran them signs in there again.
create table if not exists kith_away (
  kith_campaign_id text primary key,
  away_at integer not null
);

-- Who said yes to keeping their campaigns on Kith.town, asked once before their first.
create table if not exists kith_members (
  account_id text primary key references accounts(account_id) on delete cascade,
  linked_at integer not null
);

-- A campaign about to be made here for one on Kith.town: its GM picked it, or Kith.town asked.
-- The id is chosen first, so a try cut short is finished under the same one, and two at once make
-- one campaign. `made_at` once it is here.
create table if not exists kith_starts (
  account_id text not null references accounts(account_id) on delete cascade,
  kith_campaign_id text not null,
  site_campaign_id text not null,
  name text not null,
  picked_at integer not null,
  made_at integer,
  primary key (account_id, kith_campaign_id)
);
create index if not exists kith_starts_by_campaign on kith_starts(site_campaign_id);

-- Who left a campaign here, or was taken off it, by Kith.town's name for them, which outlives
-- their account here: no copy of one that has ended seats them again.
create table if not exists kith_players_off (
  id text not null,
  person text not null,
  off_at integer not null,
  primary key (id, person)
);

-- One row for each Campaign any of the old tables says something of. A copy still counts only for
-- the campaign it is linked to; one Kith.town let go, or had made or taken on here and is linked to
-- no more, is not asked for from here again.
insert into kith_campaigns (id, kith_campaign_id, linked_at, let_alone, taken_off, link, number,
    copy, before, settled, invite, waiting, let_go, taken_at, channel_id, channel_tried,
    channel_tried_at)
  select g.game_id, l.kith_campaign_id, l.linked_at,
    iif(l.game_id is null and u.game_id is null
      and (c.game_id is not null or a.game_id is not null or p.game_id is not null), 1, 0),
    iif(u.game_id is null, null, coalesce(c.kith_campaign_id, a.kith_campaign_id, p.kith_campaign_id, '')),
    iif(c.kith_campaign_id = l.kith_campaign_id, c.link, null),
    coalesce(c.number, 0), c.copy, c.before, coalesce(c.settled, 0), c.invite,
    iif(c.kith_campaign_id = l.kith_campaign_id and c.link is not null, c.waiting, '[]'),
    coalesce(c.let_go, iif(c.kith_campaign_id is l.kith_campaign_id, null, c.link)),
    c.taken_at, h.channel_id, h.tried_id, h.tried_at
  from (select game_id from kith_links union select game_id from kith_copies
      union select game_id from kith_unlinked union select game_id from kith_adoptions
      union select game_id from kith_provisions where linked_at is not null) g
    left join kith_links l on l.game_id = g.game_id
    left join kith_copies c on c.game_id = g.game_id
    left join kith_unlinked u on u.game_id = g.game_id
    left join kith_adoptions a on a.game_id = g.game_id
    left join (select game_id, max(kith_campaign_id) as kith_campaign_id from kith_provisions
      where linked_at is not null group by game_id) p on p.game_id = g.game_id
    left join kith_channels h on h.game_id = g.game_id and h.kith_campaign_id = l.kith_campaign_id
  where true on conflict do nothing;

insert into kith_members (account_id, linked_at)
  select k.person_id, k.linked_at from kith_linked k join accounts a on a.account_id = k.person_id
  where true on conflict do nothing;

-- What a GM picked, then what Kith.town asked for.
insert into kith_starts (account_id, kith_campaign_id, site_campaign_id, name, picked_at, made_at)
  select k.person_id, k.kith_campaign_id, k.game_id, k.name, k.picked_at,
    iif(g.game_id is null, null, k.picked_at)
  from kith_picks k join accounts a on a.account_id = k.person_id
    left join games g on g.game_id = k.game_id
  where true on conflict do nothing;
insert into kith_starts (account_id, kith_campaign_id, site_campaign_id, name, picked_at, made_at)
  select k.person_id, k.kith_campaign_id, k.game_id, coalesce(g.name, ''), k.made_at, k.linked_at
  from kith_provisions k join accounts a on a.account_id = k.person_id
    left join games g on g.game_id = k.game_id
  where true on conflict do nothing;

insert into kith_players_off (id, person, off_at)
  select game_id, discord_id, removed_at from kith_seat_removals where true on conflict do nothing;
