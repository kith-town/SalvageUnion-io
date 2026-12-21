/**
 * A wizard started from a Game's page (ADR-052 §3): `/pilots/new?game=<id>`,
 * `/mechs/new?game=<id>`, `/crawlers/new?game=<id>`. The new unit lands in that
 * Game, and finishing or cancelling returns to the Game's page in Play.
 *
 * The id is a Game room's id: letters, digits and hyphens (a UUID). Anything else is dropped,
 * so a hand-edited URL cannot aim a create or a navigation anywhere odd; the
 * Game's room still refuses a player who is not in it.
 */

const GAME_ID = /^[a-z0-9-]+$/i

/** Narrow a raw `?game=` to a Game id (routes' validateSearch). */
export function parseGameParam(value: unknown): string | undefined {
  return typeof value === 'string' && GAME_ID.test(value) ? value : undefined
}

/**
 * New Mech for a Pilot who has no working Mech (r5 B17): the Pilot and their
 * Game carried, as the Training Bay's "+ Add a Mech" carries the Pilot; from
 * Play (`back=play`) finishing returns to the Pilot's Play screen.
 */
export function newMechForPilotHref(pilotId: string, gameId: string | null, fromPlay = false) {
  const search = new URLSearchParams({
    ...(gameId === null ? {} : { game: gameId }),
    pilot: pilotId,
    ...(fromPlay ? { back: 'play' } : {})
  })
  return `/mechs/new?${search}`
}

/** A `/…/new` link that starts the wizard for `gameId`'s Game. */
export function newInGameHref(
  path: '/pilots/new' | '/mechs/new' | '/crawlers/new',
  gameId: string
) {
  return `${path}?game=${encodeURIComponent(gameId)}`
}
