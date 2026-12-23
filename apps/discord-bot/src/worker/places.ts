/**
 * The relay's `BOT_RELAY_PLACES_PATH`: where a person may bind a Game's
 * channel from the site, with no command run (ADR-068 §6). The bot reads,
 * with its own token, every server it is in: whether the person is a member,
 * and which text channels both of them can post in, overwrites applied: one the
 * bot cannot post in would swallow a Stop Sign, and one the person cannot
 * would let them speak there through the bot. Whether they may bind a Game there is the Game's to say (its Mediator), never Discord's.
 * The site binds only a channel this answers, so a pick is Discord's word,
 * never the browser's.
 */

import { ChannelType, Routes } from 'discord-api-types/v10'
import type { BindableChannel, PlacesAnswer } from 'game-domain/botWire'
import type { DiscordRest } from 'kithtown/bot/rest'
import { discordRest } from 'kithtown/bot/rest'
import { reportError } from '../reportError'
import type { Env } from './env'
import { isRefusal } from './isRefusal'

const ADMINISTRATOR = 8n
/** View Channel and Send Messages. */
const POST = 1024n | 2048n

type Overwrite = { id: string; type: number; allow: string; deny: string }
type RawChannel = {
  id: string
  type: number
  name?: string
  parent_id?: string | null
  position?: number
  permission_overwrites?: Overwrite[]
}
type RawGuild = {
  id: string
  name: string
  owner_id: string
  roles: { id: string; permissions: string }[]
}

/**
 * Whether a member can post in a channel (`POST`): Discord's own order,
 * the server's roles, then the channel's overwrites for @everyone, the
 * member's roles together, and the member.
 */
export function postsIn(
  guild: Pick<RawGuild, 'id' | 'owner_id' | 'roles'>,
  member: Member,
  channel: Pick<RawChannel, 'permission_overwrites'>
): boolean {
  if (guild.owner_id === member.userId) return true
  const role = new Map(guild.roles.map(r => [r.id, BigInt(r.permissions)]))
  let base = role.get(guild.id) ?? 0n
  for (const id of member.roles) base |= role.get(id) ?? 0n
  if ((base & ADMINISTRATOR) !== 0n) return true
  const overwrites = channel.permission_overwrites ?? []
  const apply = (o: Overwrite | undefined) => {
    if (o === undefined) return
    base &= ~BigInt(o.deny)
    base |= BigInt(o.allow)
  }
  apply(overwrites.find(o => o.id === guild.id))
  let allow = 0n
  let deny = 0n
  for (const o of overwrites) {
    if (o.type === 0 && o.id !== guild.id && member.roles.includes(o.id)) {
      allow |= BigInt(o.allow)
      deny |= BigInt(o.deny)
    }
  }
  base = (base & ~deny) | allow
  apply(overwrites.find(o => o.type === 1 && o.id === member.userId))
  return (base & POST) === POST
}

/** A member as their permissions are reckoned. */
type Member = { userId: string; roles: readonly string[] }

const TEXT: readonly number[] = [ChannelType.GuildText, ChannelType.GuildAnnouncement]

/** One server's channels every one of `members` can post in, by category then position. */
export function bindableChannels(
  guild: RawGuild,
  members: readonly Member[],
  channels: readonly RawChannel[]
): BindableChannel[] {
  const category = new Map(
    channels.filter(c => c.type === ChannelType.GuildCategory).map(c => [c.id, c])
  )
  return channels
    .filter(c => TEXT.includes(c.type) && members.every(m => postsIn(guild, m, c)))
    .sort((a, b) => {
      const ca = category.get(a.parent_id ?? '')?.position ?? -1
      const cb = category.get(b.parent_id ?? '')?.position ?? -1
      return ca - cb || (a.position ?? 0) - (b.position ?? 0)
    })
    .map(c => ({
      channelId: c.id,
      name: c.name ?? c.id,
      categoryId: c.parent_id ?? null,
      categoryName: category.get(c.parent_id ?? '')?.name ?? null
    }))
}

/** A server's places for `userId`: null where they are not a member or Discord says no, `unanswered` where it does not say. */
async function serverPlaces(
  rest: DiscordRest,
  guildId: string,
  userId: string,
  botId: string
): Promise<PlacesAnswer['servers'][number] | null | 'unanswered'> {
  try {
    const member = await rest.get<{ roles?: string[] }>(Routes.guildMember(guildId, userId))
    const [guild, channels, bot] = await Promise.all([
      rest.get<RawGuild>(Routes.guild(guildId)),
      rest.get<RawChannel[]>(Routes.guildChannels(guildId)),
      rest.get<{ roles?: string[] }>(Routes.guildMember(guildId, botId))
    ])
    const members = [
      { userId, roles: member.roles ?? [] },
      { userId: botId, roles: bot.roles ?? [] }
    ]
    const found = bindableChannels(guild, members, channels)
    return found.length === 0 ? null : { guildId, name: guild.name, channels: found }
  } catch (error) {
    if (isRefusal(error)) return null
    reportError(error, { fn: 'serverPlaces' })
    return 'unanswered'
  }
}

/** How long the servers have to answer: less than the site waits (`PLACES_WAIT_MS`), so a slow one costs only itself. */
const SERVERS_WAIT_MS = 8_000

/** Handle `POST BOT_RELAY_PLACES_PATH`. */
export async function handlePlaces(
  request: Request,
  env: Env,
  waitMs = SERVERS_WAIT_MS
): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { discordId?: unknown } | null
  const discordId = body?.discordId
  if (typeof discordId !== 'string' || !/^\d{1,25}$/.test(discordId)) {
    return Response.json({ servers: [] } satisfies PlacesAnswer, { status: 400 })
  }
  // Staging holds no token to ask with: every Campaign there is bound already (staging.sql).
  if (!env.DISCORD_TOKEN) return Response.json({ servers: [] } satisfies PlacesAnswer)
  // Somebody waits, but on a list Discord allows about once a second: a short wait beats no answer.
  const rest = discordRest(env.DISCORD_TOKEN, { retries: 1 })
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'unanswered'>(resolve => {
    timer = setTimeout(() => resolve('unanswered'), waitMs)
  })
  try {
    const guilds = await rest.get<{ id: string }[]>(Routes.userGuilds(), { limit: '200' })
    // The bot's own user carries its application's id.
    const servers = await Promise.all(
      guilds.map(g =>
        Promise.race([late, serverPlaces(rest, g.id, discordId, env.DISCORD_APPLICATION_ID)])
      )
    )
    return Response.json({
      servers: servers.filter(s => s !== null && s !== 'unanswered'),
      ...(servers.includes('unanswered') ? { unanswered: true } : {})
    } satisfies PlacesAnswer)
  } catch (error) {
    if (!isRefusal(error)) {
      reportError(error, { fn: 'handlePlaces' })
    }
    return Response.json({ servers: [], unanswered: true } satisfies PlacesAnswer)
  } finally {
    clearTimeout(timer)
  }
}
