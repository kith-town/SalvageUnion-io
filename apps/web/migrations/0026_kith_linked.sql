-- Who linked their account to Kith.town in the dialog before their first new Campaign
-- (src/worker/shared/kithStart.ts): no Campaign is started here by anybody else.
-- Campaigns from before it stand as they are. `discord_id` names them as `memberships`
-- does. Gone with their account (accountDeletion.ts).
create table kith_linked (
  discord_id text primary key,
  linked_at integer not null
);

-- A campaign its Mediator picked on Kith.town for a Game about to be made. Kith notes the
-- pick under the Game's id first, and may ask for the link (`KithSite.adopt`) before the
-- Game is there: for a moment that is "ask again", not a refusal. A start that
-- failed is tried again under the same id, as Kith has the pick already, and one whose answer
-- got lost finds its Game. Gone at the next pick once the Game is made, and with the Game.
create table kith_picks (
  discord_id text not null,
  kith_campaign_id text not null,
  game_id text not null unique,
  name text not null,
  picked_at integer not null,
  primary key (discord_id, kith_campaign_id)
);
