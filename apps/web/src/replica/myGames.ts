import { roomsHeard } from './roomSocket'

/** The player's Games, as the Worker last listed them (`RoomFeed`); null before it answers. */
let games: ReadonlySet<string> | null = null
/** Those of them hidden with their Kith.town campaign (kith.md §9). */
let hidden: ReadonlySet<string> = new Set()

/**
 * Hold the player's Games as the Worker lists them, or null when unknown (the
 * feed is down). A changed list is heard as a room opening is, so a write held
 * for a Game the player has left can be told now.
 */
export function holdGames(gameIds: readonly string[] | null, away: readonly string[] = []): void {
  games = gameIds === null ? null : new Set([...gameIds, ...away])
  hidden = new Set(away)
  if (games !== null) roomsHeard()
}

/** Whether `gameId` is a Game the player is known no longer to be in: it ended, or they left. */
export function gameGone(gameId: string | null): boolean {
  return gameId !== null && games !== null && !games.has(gameId)
}

/** Whether `gameId` is a Game of theirs that is hidden: their own units there went to the Training Bay. */
export function gameHidden(gameId: string | null): boolean {
  return gameId !== null && hidden.has(gameId)
}

/** Their Games that show, as last listed; null while unknown. */
export function gamesShown(): string[] | null {
  return games === null ? null : [...games].filter(gameId => !hidden.has(gameId))
}
