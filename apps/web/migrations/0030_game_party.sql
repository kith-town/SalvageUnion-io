-- The Pilots a Game's players have in it, as JSON (`InvitePilot[]`), written with
-- its row by its room's publish and shown on its invite. Null until its room next publishes.
alter table games add column party text;
