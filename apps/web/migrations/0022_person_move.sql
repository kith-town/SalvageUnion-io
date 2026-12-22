-- People here get one id for good: their account's, in place of the name Discord
-- or Kith.town gives them (docs/architecture/rooms.md). The move runs once, on asking
-- (src/worker/shared/personMove.ts); until it has, everything reads as before.

-- The name each person had before the move, and the account id that took its place.
create table person_ids (
  old_id text primary key,
  person_id text not null
);
create index person_ids_by_person on person_ids (person_id);

-- One row. `moved`: people are named by account id. `paused`: nothing is saved
-- while the move runs. `ask`: what to run next. `beat_at`: the running move's last sign of life,
-- and `holder` the one run that may write.
create table person_move (
  id integer primary key check (id = 1),
  moved integer not null default 0,
  paused integer not null default 0,
  ask text check (ask in ('rehearse', 'move', 'undo')),
  run text,
  beat_at integer,
  changing integer not null default 0,
  holder text,
  report text
);
insert into person_move (id) values (1);
