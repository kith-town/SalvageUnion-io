-- Hand-overs asked of Kith.town and not known to stand both there and here yet
-- (src/worker/shared/kithHandBack.ts). Written before Kith.town is asked, and gone once
-- the Game has made the change, or Kith.town has taken back one it didn't.
-- `asked_by` is the Mediator who asked, whom it goes back to while they still run the Game
-- (nobody once their account is gone); `kith_campaign_id` is the campaign asked about, null for one not linked yet;
-- `discord_id` is whom it was to be handed to, `ran_before` whether they ran it there already
-- (a circle's owner runs what is in it, beside its GM); nobody else settles it before `free_at`.
-- Gone too with its Game (roomRows.ts) or the person's account (accountDeletion.ts).
create table kith_hand_backs (
  game_id text primary key,
  kith_campaign_id text,
  discord_id text not null,
  asked_by text,
  ran_before integer not null default 0,
  owed_at integer not null,
  free_at integer not null
);

-- The names given to Games while Kith.town had no campaign for them: newer than the one
-- Kith.town made its campaign under, when the two are linked (src/worker/shared/kithSay.ts).
create table kith_names_owed (
  game_id text primary key,
  name text not null
);
