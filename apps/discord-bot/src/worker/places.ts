/**
 * The relay's `BOT_RELAY_PLACES_PATH`: where a person may bind a Game's
 * channel from the site, with no command run (ADR-068 §6). The bot reads,
 * with its own token, every server it is in: whether the person is a member,
 * and which text channels they can see, overwrites applied. Whether they may
 * bind a Game there is the Game's to say (its Mediator), never Discord's.
 * The site binds only a channel this answers, so a pick is Discord's word,
 * never the browser's.
 */

import type { REST } from '@discordjs/rest'
import { DiscordAPIError, HTTPError } from '@discordjs/rest'
import { ChannelType, Routes } from 'discord-api-types/v10'
import type { BindableChannel, PlacesAnswer } from 'game-domain/botWire'
import { reportError } from '../reportError'
import { oneShotRest } from './oneShotRest'

const ADMINISTRATOR = 8n
const VIEW_CHANNEL = 1024n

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
 * Whether a member can see a channel (View Channel): Discord's own order,
 * the server's roles, then the channel's overwrites for @everyone, the
 * member's roles together, and the member.
 */
export function seesChannel(
  guild: Pick<RawGuild, 'id' | 'owner_id' | 'roles'>,
  member: { userId: string; roles: readonly string[] },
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
  return (base & VIEW_CHANNEL) !== 0n
}

const TEXT: readonly number[] = [ChannelType.GuildText, ChannelType.GuildAnnouncement]

/** One server's bindable channels for the member, by category then position. */
export function bindableChannels(
  guild: RawGuild,
  member: { userId: string; roles: readonly string[] },
  channels: readonly RawChannel[]
): BindableChannel[] {
  const category = new Map(
    channels.filter(c => c.type === ChannelType.GuildCategory).map(c => [c.id, c])
  )
  return channels
    .filter(c => TEXT.includes(c.type) && seesChannel(guild, member, c))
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

/** A server's places for `userId`, or null where they are not a member or Discord says no. */
async function serverPlaces(
  rest: REST,
  guildId: string,
  userId: string
): Promise<PlacesAnswer['servers'][number] | null> {
  try {
    const member = (await rest.get(Routes.guildMember(guildId, userId))) as { roles?: string[] }
    const guild = (await rest.get(Routes.guild(guildId))) as RawGuild
    const channels = (await rest.get(Routes.guildChannels(guildId))) as RawChannel[]
    const found = bindableChannels(guild, { userId, roles: member.roles ?? [] }, channels)
    return found.length === 0 ? null : { guildId, name: guild.name, channels: found }
  } catch (error) {
    if (!(error instanceof DiscordAPIError || error instanceof HTTPError)) {
      reportError(error, { fn: 'serverPlaces' })
    }
    return null
  }
}

/** Handle `POST BOT_RELAY_PLACES_PATH`. */
export async function handlePlaces(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { discordId?: unknown } | null
  const discordId = body?.discordId
  if (typeof discordId !== 'string' || !/^\d{1,25}$/.test(discordId)) {
    return Response.json({ servers: [] } satisfies PlacesAnswer, { status: 400 })
  }
  const rest = oneShotRest(env.DISCORD_TOKEN)
  try {
    const guilds = (await rest.get(Routes.userGuilds(), {
      query: new URLSearchParams({ limit: '200' })
    })) as { id: string }[]
    const servers = await Promise.all(guilds.map(g => serverPlaces(rest, g.id, discordId)))
    return Response.json({
      servers: servers.filter(s => s !== null)
    } satisfies PlacesAnswer)
  } catch (error) {
    if (!(error instanceof DiscordAPIError || error instanceof HTTPError)) {
      reportError(error, { fn: 'handlePlaces' })
    }
    return Response.json({ servers: [] } satisfies PlacesAnswer)
  }
}
