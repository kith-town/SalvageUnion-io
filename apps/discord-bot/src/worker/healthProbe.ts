import type { APIUser } from 'discord-api-types/v10'
import { Routes } from 'discord-api-types/v10'
import { DiscordRestError, discordRest } from 'kithtown/bot/rest'

/** What Discord answered `/health`'s token check, or that it could not be reached. */
export type Probe = { discordStatus: number; botUser: string | null } | 'unreachable'

/** How long one isolate reuses Discord's answer to `/health`'s probe. */
const PROBE_TTL_MS = 60_000

/**
 * The last probe, per isolate. `/health` is public, and every uncached probe
 * spends the bot token's rate limit, which the relay and the follow-ups share.
 */
let lastProbe: { token: string; at: number; probe: Probe } | null = null

/**
 * Forget the cached probe, so a test's stubbed Discord is asked.
 * @testOnly
 */
export function resetHealthProbe(): void {
  lastProbe = null
}

/**
 * Ask Discord who the token belongs to (`GET /users/@me`), reusing an answer
 * younger than `PROBE_TTL_MS`. One attempt, no waiting out a rate limit: a
 * probe reports what Discord answered.
 */
export async function probeDiscord(token: string): Promise<Probe> {
  const now = Date.now()
  if (lastProbe !== null && lastProbe.token === token && now - lastProbe.at < PROBE_TTL_MS) {
    return lastProbe.probe
  }
  let probe: Probe
  try {
    const me = await discordRest(token).get<Partial<APIUser>>(Routes.user())
    probe = { discordStatus: 200, botUser: me.username ?? null }
  } catch (err) {
    probe =
      err instanceof DiscordRestError ? { discordStatus: err.status, botUser: null } : 'unreachable'
  }
  lastProbe = { token, at: now, probe }
  return probe
}
