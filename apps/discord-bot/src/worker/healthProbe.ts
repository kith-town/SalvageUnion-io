import type { APIApplication } from 'discord-api-types/v10'
import { Routes } from 'discord-api-types/v10'
import { DiscordRestError, discordRest } from 'kithtown/bot/rest'

/** What Discord answered `/health`'s token check, or that it could not be reached. */
export type Probe =
  | {
      discordStatus: number
      botUser: string | null
      /** The Interactions Endpoint URL Discord sends this app's commands to. */
      endpoint: string | null
      /** The key Discord signs them with. */
      publicKey: string | null
    }
  | 'unreachable'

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
 * Ask Discord for the token's app (`GET /applications/@me`), reusing an answer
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
    const app = await discordRest(token).get<Partial<APIApplication>>(Routes.currentApplication())
    probe = {
      discordStatus: 200,
      botUser: app.bot?.username ?? null,
      endpoint: app.interactions_endpoint_url ?? null,
      publicKey: app.verify_key ?? null
    }
  } catch (err) {
    probe =
      err instanceof DiscordRestError
        ? { discordStatus: err.status, botUser: null, endpoint: null, publicKey: null }
        : 'unreachable'
  }
  lastProbe = { token, at: now, probe }
  return probe
}
