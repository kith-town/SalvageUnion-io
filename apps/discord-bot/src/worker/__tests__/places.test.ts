import { describe, expect, spyOn, test } from 'bun:test'
import { ChannelType } from 'discord-api-types/v10'
import type { PlacesAnswer } from 'game-domain/botWire'
import { BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import type { Env } from '../env'
import { bindableChannels, handlePlaces, postsIn } from '../places'
import { Relay } from '../relay'
import { withFetchStub } from './stubFetch'

/**
 * Where someone may bind a Game's channel from the site (`../places.ts`):
 * View Channel the way Discord reckons it, and the relay that reads every
 * server the bot is in. Discord is `fetch`, stubbed per test.
 */

const stubFetch = withFetchStub()

const GUILD = {
  id: 'g1',
  name: 'The Wastes',
  owner_id: 'owner',
  roles: [
    { id: 'g1', permissions: '0' }, // @everyone
    { id: 'crew', permissions: '3072' }, // View Channel and Send Messages
    { id: 'watchers', permissions: '1024' }, // View Channel alone
    { id: 'admins', permissions: '8' } // Administrator
  ]
}
const rae = (roles: string[] = []) => ({ userId: 'rae', roles })
const overwrite = (id: string, type: 0 | 1, allow: string, deny: string) => ({
  id,
  type,
  allow,
  deny
})

describe('the channels someone can post in', () => {
  test('the owner and an Administrator always can', () => {
    expect(postsIn(GUILD, { userId: 'owner', roles: [] }, {})).toBe(true)
    expect(
      postsIn(GUILD, rae(['admins']), {
        permission_overwrites: [overwrite('g1', 0, '0', '1024')]
      })
    ).toBe(true)
  })

  test('a role allows it; the channel’s overwrites take it or give it', () => {
    expect(postsIn(GUILD, rae(), {})).toBe(false)
    expect(postsIn(GUILD, rae(['crew']), {})).toBe(true)
    expect(
      postsIn(GUILD, rae(['crew']), {
        permission_overwrites: [overwrite('crew', 0, '0', '1024')]
      })
    ).toBe(false)
    expect(
      postsIn(GUILD, rae(), { permission_overwrites: [overwrite('rae', 1, '3072', '0')] })
    ).toBe(true)
    // A member's own deny outranks a role's allow.
    expect(
      postsIn(GUILD, rae(['crew']), {
        permission_overwrites: [overwrite('rae', 1, '0', '1024')]
      })
    ).toBe(false)
    // Seeing one is not posting in it, whichever way it is kept from them.
    expect(postsIn(GUILD, rae(['watchers']), {})).toBe(false)
    expect(
      postsIn(GUILD, rae(['crew']), { permission_overwrites: [overwrite('g1', 0, '0', '2048')] })
    ).toBe(false)
    // Manage Channels is not asked: binding is the Mediator's (ADR-068 §6).
    expect(postsIn(GUILD, rae(['crew']), {})).toBe(true)
  })

  test('only text channels, by category, named with it', () => {
    const channels = [
      { id: 'c2', type: ChannelType.GuildCategory, name: 'Salvage', position: 1 },
      { id: 'c1', type: ChannelType.GuildCategory, name: 'Lobby', position: 0 },
      { id: 't3', type: ChannelType.GuildText, name: 'rolls', parent_id: 'c2', position: 0 },
      { id: 't1', type: ChannelType.GuildText, name: 'general', parent_id: 'c1', position: 0 },
      { id: 'v1', type: ChannelType.GuildVoice, name: 'table', parent_id: 'c2', position: 1 },
      { id: 't0', type: ChannelType.GuildText, name: 'rules', position: 0 }
    ]
    expect(bindableChannels(GUILD, [rae(['crew'])], channels)).toEqual([
      { channelId: 't0', name: 'rules', categoryId: null, categoryName: null },
      { channelId: 't1', name: 'general', categoryId: 'c1', categoryName: 'Lobby' },
      { channelId: 't3', name: 'rolls', categoryId: 'c2', categoryName: 'Salvage' }
    ])
  })

  test('only a channel both of them can post in', () => {
    const hidden = [overwrite('crew', 0, '0', '2048')]
    const channels = [
      { id: 't1', type: ChannelType.GuildText, name: 'rolls' },
      { id: 't2', type: ChannelType.GuildText, name: 'private', permission_overwrites: hidden }
    ]
    const names = (...members: Parameters<typeof bindableChannels>[1]) =>
      bindableChannels(GUILD, members, channels).map(c => c.name)
    const bot = { userId: 'app', roles: ['crew'] }
    expect(names(rae(['admins']))).toEqual(['rolls', 'private'])
    expect(names(rae(['admins']), bot)).toEqual(['rolls'])
    expect(names({ userId: 'app', roles: ['admins'] }, rae(['crew']))).toEqual(['rolls'])
  })
})

describe('the places relay', () => {
  const ask = async (discordId: unknown) => {
    const res = await new Relay(
      {} as never,
      {
        DISCORD_TOKEN: 'a-token',
        DISCORD_APPLICATION_ID: 'app'
      } as Env
    ).fetch(
      new Request(`https://relay${BOT_RELAY_PLACES_PATH}`, {
        method: 'POST',
        body: JSON.stringify({ discordId })
      })
    )
    return { status: res.status, body: (await res.json()) as PlacesAnswer }
  }

  test('the servers the bot is in where they are a member and see a channel', async () => {
    stubFetch(async input => {
      const path = new URL(String(input)).pathname.replace('/api/v10', '')
      if (path === '/users/@me/guilds') return Response.json([{ id: 'g1' }, { id: 'g2' }])
      if (path === '/guilds/g1/members/app') return Response.json({ roles: ['crew'] })
      if (path === '/guilds/g1/members/111') return Response.json({ roles: ['crew'] })
      if (path === '/guilds/g2/members/111')
        return Response.json({ message: 'Unknown Member', code: 10007 }, { status: 404 })
      if (path === '/guilds/g1') return Response.json(GUILD)
      if (path === '/guilds/g1/channels')
        return Response.json([{ id: 't1', type: ChannelType.GuildText, name: 'rolls' }])
      return Response.json({ message: 'no' }, { status: 404 })
    })
    expect(await ask('111')).toEqual({
      status: 200,
      body: {
        servers: [
          {
            guildId: 'g1',
            name: 'The Wastes',
            channels: [{ channelId: 't1', name: 'rolls', categoryId: null, categoryName: null }]
          }
        ]
      }
    })
  })

  test('Discord not answering is said, never passed off as no servers; a bad id is refused', async () => {
    stubFetch(async () => Response.json({ message: 'Unauthorized' }, { status: 401 }))
    expect((await ask('111')).body).toEqual({ servers: [], unanswered: true })
    expect((await ask('rae')).status).toBe(400)
  })

  test('one server that does not answer leaves the others, and says the list is short', async () => {
    const logged = spyOn(console, 'error').mockImplementation(() => {})
    stubFetch(async input => {
      const path = new URL(String(input)).pathname.replace('/api/v10', '')
      if (path === '/users/@me/guilds') return Response.json([{ id: 'g1' }, { id: 'g2' }])
      if (path.startsWith('/guilds/g2')) return Response.json({}, { status: 503 })
      if (path.startsWith('/guilds/g1/members/')) return Response.json({ roles: ['crew'] })
      if (path === '/guilds/g1') return Response.json(GUILD)
      return Response.json([{ id: 't1', type: ChannelType.GuildText, name: 'rolls' }])
    })
    try {
      expect((await ask('111')).body).toMatchObject({
        servers: [{ guildId: 'g1' }],
        unanswered: true
      })
    } finally {
      logged.mockRestore()
    }
  })

  test('a server still silent when the time is up costs only itself', async () => {
    stubFetch(async input => {
      const path = new URL(String(input)).pathname.replace('/api/v10', '')
      if (path === '/users/@me/guilds') return Response.json([{ id: 'g1' }, { id: 'g2' }])
      if (path.startsWith('/guilds/g2')) return new Promise<Response>(() => {})
      if (path.startsWith('/guilds/g1/members/')) return Response.json({ roles: ['crew'] })
      if (path === '/guilds/g1') return Response.json(GUILD)
      return Response.json([{ id: 't1', type: ChannelType.GuildText, name: 'rolls' }])
    })
    const res = await handlePlaces(
      new Request('https://relay/', { method: 'POST', body: JSON.stringify({ discordId: '111' }) }),
      { DISCORD_TOKEN: 'a-token', DISCORD_APPLICATION_ID: 'app' } as Env,
      50
    )
    expect(await res.json()).toMatchObject({ servers: [{ guildId: 'g1' }], unanswered: true })
  })

  test('a rate limit waited out once, then said, and reported; a refusal is not reported', async () => {
    const logged = spyOn(console, 'error').mockImplementation(() => {})
    try {
      stubFetch(async () => Response.json({ message: 'Unauthorized' }, { status: 401 }))
      await ask('111')
      expect(logged).not.toHaveBeenCalled()
      let asked = 0
      stubFetch(async () => {
        asked += 1
        return Response.json({ retry_after: 0.01 }, { status: 429 })
      })
      expect((await ask('111')).body).toEqual({ servers: [], unanswered: true })
      expect(asked).toBe(2)
      expect(logged).toHaveBeenCalledTimes(1)
    } finally {
      logged.mockRestore()
    }
  })
})
