-- contract: no deployed Worker reads or writes these tables. The code that did is out of production
-- since 2026-12-27 (ec358b2), and each is empty there and on staging (0032).
-- `person_move` stays: its one row is the only record that the accounts were moved.
drop table kith_seat_asks;
drop table kith_names_owed;
drop table kith_hand_backs;
drop table kith_joins;
drop table kith_leaves;
