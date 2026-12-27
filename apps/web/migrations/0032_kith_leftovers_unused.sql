-- What this site kept of its talks with Kith.town before it held copies (0031): answers about
-- seats, and the names, hand-overs, joins and leavings still to be told. Nothing
-- has written them since. Emptied now, as ending a Game or deleting an account no longer clears
-- them; the tables go, with `person_move`, once no code in production names them.
-- `kith_hidden` keeps its rows: GMs' own choices to hide the tab, saved nowhere else.
delete from kith_seat_asks;
delete from kith_names_owed;
delete from kith_hand_backs;
delete from kith_joins;
delete from kith_leaves;
