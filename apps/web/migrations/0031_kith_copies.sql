-- Kith.town keeps the Campaigns linked to it, and this site a copy of each
-- (src/worker/shared/kithCopy.ts, docs/architecture/kith.md §11): a higher number replaces a
-- lower one, whole. `before` is the copy it replaced, to put one back by hand; `settled`, the
-- last number whose name, Mediator, players, invite and channel are in the Game; `invite`,
-- Kith.town's last code, whose change ends the Game's own old one; `waiting`, the players on it
-- who have no account here yet. `link` is null once Kith.town let the Game go, and `let_go` the
-- link it had, so a copy of it that comes late links nothing again.
create table if not exists kith_copies (
  game_id text primary key,
  link text,
  number integer not null,
  kith_campaign_id text not null,
  copy text not null,
  before text,
  settled integer not null default 0,
  invite text,
  waiting text not null default '[]',
  let_go text,
  taken_at integer not null
);
create index if not exists kith_copies_invite on kith_copies(invite);
