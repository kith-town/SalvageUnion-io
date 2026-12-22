import { describe, expect, spyOn, test } from 'bun:test'
import { ChannelType } from 'discord-api-types/v10'
import type { PlacesAnswer } from 'game-domain/botWire'
import { BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import { bindableChannels, seesChannel } from '../places'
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
    { id: 'crew', permissions: '1024' }, // View Channel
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

describe('the channels someone can see', () => {
  test('the owner and an Administrator always see one', () => {
    expect(seesChannel(GUILD, { userId: 'owner', roles: [] }, {})).toBe(true)
    expect(
      seesChannel(GUILD, rae(['admins']), {
        permission_overwrites: [overwrite('g1', 0, '0', '1024')]
      })
    ).toBe(true)
  })

  test('a role shows it; the channel’s overwrites hide it or show it', () => {
    expect(seesChannel(GUILD, rae(), {})).toBe(false)
    expect(seesChannel(GUILD, rae(['crew']), {})).toBe(true)
    expect(
      seesChannel(GUILD, rae(['crew']), {
        permission_overwrites: [overwrite('crew', 0, '0', '1024')]
      })
    ).toBe(false)
    expect(
      seesChannel(GUILD, rae(), { permission_overwrites: [overwrite('rae', 1, '1024', '0')] })
    ).toBe(true)
    // A member's own deny outranks a role's allow.
    expect(
      seesChannel(GUILD, rae(['crew']), {
        permission_overwrites: [overwrite('rae', 1, '0', '1024')]
      })
    ).toBe(false)
    // Manage Channels is not asked: binding is the Mediator's (ADR-068 §6).
    expect(seesChannel(GUILD, rae(['crew']), {})).toBe(true)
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
    expect(bindableChannels(GUILD, rae(['crew']), channels)).toEqual([
      { channelId: 't0', name: 'rules', categoryId: null, categoryName: null },
      { channelId: 't1', name: 'general', categoryId: 'c1', categoryName: 'Lobby' },
      { channelId: 't3', name: 'rolls', categoryId: 'c2', categoryName: 'Salvage' }
    ])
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

  test('Discord out of reach is no servers; a bad id is refused', async () => {
    stubFetch(async () => Response.json({ message: 'Unauthorized' }, { status: 401 }))
    expect((await ask('111')).body).toEqual({ servers: [] })
    expect((await ask('rae')).status).toBe(400)
  })

  test('a rate limit is no servers, and is reported; a refusal is not', async () => {
    const logged = spyOn(console, 'error').mockImplementation(() => {})
    try {
      stubFetch(async () => Response.json({ message: 'Unauthorized' }, { status: 401 }))
      await ask('111')
      expect(logged).not.toHaveBeenCalled()
      stubFetch(async () => Response.json({ retry_after: 1 }, { status: 429 }))
      expect((await ask('111')).body).toEqual({ servers: [] })
      expect(logged).toHaveBeenCalledTimes(1)
    } finally {
      logged.mockRestore()
    }
  })
})
