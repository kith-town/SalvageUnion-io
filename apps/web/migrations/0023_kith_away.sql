-- Kith.town campaigns hidden there because whoever runs them deleted their
-- Kith.town account (KithSite.shown, src/worker/shared/kithAway.ts): a Game
-- linked to one is left out of this site for everybody until Kith.town says it
-- shows again. Kept by Kith's id alone, so a Game linked after that is hidden too.
create table if not exists kith_away (
  kith_campaign_id text primary key,
  away_at integer not null
);
