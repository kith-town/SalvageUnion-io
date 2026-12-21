import { DiscordRestError } from 'kithtown/bot/rest'

/**
 * Whether Discord answered no: a channel the bot cannot see, a member it does
 * not know. Expected, so not reported. A rate limit is not a no, and is.
 */
export const isRefusal = (error: unknown): boolean =>
  error instanceof DiscordRestError && error.status !== 429
