-- contract: the Worker in production reads `person_id` and names neither column when it writes (0034,
-- live since December 27), so it runs on this schema too, before and after a rollback.
--
-- `person_id` takes the column's place: the second name 0034 gave it goes, and the column itself
-- is renamed. Its rows, keys and indexes stay as they are.
alter table memberships drop column person_id;
alter table memberships rename column discord_id to person_id;
alter table account_totals drop column person_id;
alter table account_totals rename column discord_id to person_id;
alter table kith_provisions drop column person_id;
alter table kith_provisions rename column discord_id to person_id;
alter table kith_adoptions drop column person_id;
alter table kith_adoptions rename column discord_id to person_id;
alter table kith_linked drop column person_id;
alter table kith_linked rename column discord_id to person_id;
alter table kith_picks drop column person_id;
alter table kith_picks rename column discord_id to person_id;
