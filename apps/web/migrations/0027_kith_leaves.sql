-- Players who came off a Game here that is on Kith.town, until Kith.town has heard
-- (src/worker/shared/kithLeaves.ts): they left, or its Mediator removed them
-- (`removed`). Told after the answer, and again hourly while Kith.town could not take
-- it. While one waits, Kith seating them (`KithSite.seat`) is refused unless they
-- followed an invite since. Joining here again clears it; the Game ending does not.
create table kith_leaves (
  game_id text not null,
  person text not null,
  kith_campaign_id text not null,
  removed integer not null default 0,
  left_at integer not null,
  primary key (game_id, person)
);
-- When a player last joined here or followed its invite again, so Kith's late word that they
-- left before then takes nobody off (`KithSite.unseat`), and when they followed the Mediator's invite, until
-- they are on the Kith table (`invited_at`). None for a player who joined before this.
create table kith_joins (
  game_id text not null,
  person text not null,
  joined_at integer not null,
  invited_at integer,
  primary key (game_id, person)
);
-- Kith.town's own words for refusing a seat, for that player's page; null when it seated them.
alter table kith_seat_asks add column refusal text;
