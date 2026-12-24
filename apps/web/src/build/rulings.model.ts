/**
 * The owner's rulings on round six's Builder choices, each in one place
 * (r6 E2, E3, E7, E11). Each constant is the Recommended choice; flipping one
 * switches the behaviour it names wherever it is read.
 */

// E2: "Update the pattern from this Mech" writes the pattern alone; other
// Mechs built from it then show their own drift stamp. The other choice (also
// update every linked Mech, which writes to Mechs that may be in Games) is
// not built, so this ruling has no switch.

/**
 * E3: a delete that has an Undo asks nothing first: a Mech, and a pattern
 * (held while its notice shows). `false` keeps the confirm for a pattern,
 * whose shared links stop working for everyone.
 */
export const PATTERN_DELETE_SKIPS_CONFIRM = true

/**
 * E7: Change Chassis keeps the Systems and Modules that will not fit, marked
 * RULE BREAKING (caps are Free Edit's to override). `false` leaves them off,
 * as before, after the preview lists them.
 */
export const CHASSIS_SWAP_KEEPS_OVERFLOW = true

/**
 * E11: every public pattern credits its maker's display name ("Made by"), and
 * Share says so when it is made public. `false` credits only a pattern also
 * shared on the Reference.
 */
export const CREDIT_EVERY_PUBLIC_PATTERN = true
