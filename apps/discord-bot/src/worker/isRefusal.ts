import { DiscordRestError } from 'kithtown/bot/rest'

/**
 * Whether Discord answered no: a channel the bot cannot see, a member it does
 * not know. Expected, so not reported. A rate limit or a fault of Discord's own
 * is not a no, and is.
 */
export const isRefusal = (error: unknown): boolean =>
  error instanceof DiscordRestError && error.status !== 429 && error.status < 500
