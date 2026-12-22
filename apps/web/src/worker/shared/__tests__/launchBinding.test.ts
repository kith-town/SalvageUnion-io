import { describe, expect, it } from 'bun:test'
import type { BotRelay } from 'game-domain/botWire'
import { BOT_RELAY_CHANNEL_PATH, BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import { bindingForGame } from '../channelBindings'
import {
  bindablePlaces,
  bindHere,
  bindPicked,
  DISCORD_DID_NOT_ANSWER,
  launchAnswer,
  NOT_PRESENT,
  NOT_YOURS_TO_BIND
} from '../launchBinding'
import { publishGame, testDb } from './d1'

/** Rosa mediates Reclamation; Tam plays in it; Ines is in no Game. */
async function table() {
  const db = testDb()
  await publishGame(db, 'g-1', {
    name: 'Reclamation',
    mediatedBy: 'Rosa',
    members: [
      { discordId: 'rosa', mediator: true },
      { discordId: 'tam', mediator: false }
    ]
  })
  return db
}

/**
 * The bot, saying every channel sits in the Eldridge Coast's category, and
 * that Activity instance `inst-<channel>` runs in that channel with its caller.
 */
function bot(asked: string[] = []): BotRelay {
  return {
    fetch: async (url, init) => {
      asked.push(new URL(url).pathname)
      const { channelId, instanceId } = JSON.parse(String(init?.body)) as {
        channelId: string
        instanceId?: string
      }
      return Response.json({
        categoryId: 'cat-eldridge',
        guildId: 'server',
        name: `ch-${channelId}`,
        ...(instanceId === undefined ? {} : { present: instanceId === `inst-${channelId}` })
      })
    }
  }
}

/** Rosa's tap in channel 100, from the Activity instance running there. */
const HERE = { channelId: '100', gameId: 'g-1', instanceId: 'inst-100' }

/** A caller by both names: the rooms' and Discord's. */
const as = (person: string) => ({ discordId: '111', person })

describe('the Activity’s launch (ADR-068 §6)', () => {
  it('a Mediator in an unbound channel may run their Campaign here; a player may not', async () => {
    const db = await table()
    expect(await launchAnswer(db, bot(), 'rosa', '100')).toEqual({
      game: null,
      bindable: [{ gameId: 'g-1', gameName: 'Reclamation' }]
    })
    expect(await launchAnswer(db, bot(), 'tam', '100')).toEqual({ game: null, bindable: [] })
  })

  it('the one-tap bind binds the channel and its category, so the whole category opens it', async () => {
    const db = await table()
    const asked: string[] = []
    expect(await bindHere(db, bot(asked), as('rosa'), HERE)).toEqual({
      gameId: 'g-1',
      gameName: 'Reclamation'
    })
    expect(asked).toEqual([BOT_RELAY_CHANNEL_PATH])
    expect(await bindingForGame(db, 'g-1')).toMatchObject({
      channelId: '100',
      channelName: 'ch-100'
    })
    expect(await launchAnswer(db, bot(), 'tam', '200')).toEqual({
      game: { gameId: 'g-1', gameName: 'Reclamation' },
      bindable: []
    })
    // Somebody not in the Game is offered nothing to take over.
    expect(await launchAnswer(db, bot(), 'ines', '200')).toEqual({ game: null, bindable: [] })
  })

  it('a player cannot bind; without the bot, the channel alone is matched', async () => {
    const db = await table()
    await expect(bindHere(db, bot(), as('tam'), HERE)).rejects.toThrow(
      'Only the Campaign’s Mediator'
    )
    await bindHere(db, bot(), as('rosa'), HERE)
    expect((await launchAnswer(db, undefined, 'tam', '100')).game?.gameId).toBe('g-1')
    expect((await launchAnswer(db, undefined, 'tam', '200')).game).toBeNull()
  })

  it('binds only the channel Discord says the Activity runs in, never one merely named', async () => {
    const db = await table()
    const elsewhere = { ...HERE, instanceId: 'inst-999' }
    await expect(bindHere(db, bot(), as('rosa'), elsewhere)).rejects.toThrow(NOT_PRESENT)
    await expect(bindHere(db, undefined, as('rosa'), HERE)).rejects.toThrow(NOT_PRESENT)
    expect(await bindingForGame(db, 'g-1')).toBeNull()
  })

  it('a bot that fails says nowhere, never an error', async () => {
    const db = await table()
    const broken: BotRelay = {
      fetch: async () => {
        throw new Error('down')
      }
    }
    expect(await launchAnswer(db, broken, 'rosa', '100')).toMatchObject({ game: null })
  })

  it('Discord not answering is said as that, never as no channel or no longer theirs', async () => {
    const db = await table()
    const pick = { gameId: 'g-1', channelId: '300' }
    const bots: BotRelay[] = [
      { fetch: async () => Response.json({ servers: [], unanswered: true }) },
      { fetch: async () => new Response(null, { status: 500 }) },
      { fetch: () => Promise.reject(new Error('timed out')) }
    ]
    for (const silent of bots) {
      expect(await bindablePlaces(silent, '111')).toEqual({ servers: [], unanswered: true })
      await expect(bindPicked(db, silent, as('rosa'), pick)).rejects.toThrow(DISCORD_DID_NOT_ANSWER)
    }
    expect(await bindablePlaces(undefined, '111')).toEqual({ servers: [] })
    // Signed in without Discord: nobody to ask about, and nothing to try again.
    expect(await bindablePlaces(bots[0], 'account:u1')).toEqual({ servers: [] })
  })

  it('binds a channel picked on the site, only one the bot says the caller manages', async () => {
    const db = await table()
    const places: BotRelay = {
      fetch: async url => {
        expect(new URL(url).pathname).toBe(BOT_RELAY_PLACES_PATH)
        return Response.json({
          servers: [
            {
              guildId: 'server',
              name: 'The Wastes',
              channels: [
                { channelId: '300', name: 'rolls', categoryId: 'cat-1', categoryName: 'Salvage' }
              ]
            }
          ]
        })
      }
    }
    await expect(
      bindPicked(db, places, as('rosa'), { gameId: 'g-1', channelId: '999' })
    ).rejects.toThrow(NOT_YOURS_TO_BIND)
    await expect(
      bindPicked(db, undefined, as('rosa'), { gameId: 'g-1', channelId: '300' })
    ).rejects.toThrow(NOT_YOURS_TO_BIND)
    expect(await bindPicked(db, places, as('rosa'), { gameId: 'g-1', channelId: '300' })).toEqual({
      gameId: 'g-1',
      gameName: 'Reclamation'
    })
    expect(await bindingForGame(db, 'g-1')).toMatchObject({
      channelId: '300',
      channelName: 'rolls'
    })
    // Its category came with it: the Activity launched anywhere in it opens the Game.
    expect((await launchAnswer(db, undefined, 'tam', '301')).game).toBeNull()
    const inCategory: BotRelay = {
      fetch: async () => Response.json({ categoryId: 'cat-1', guildId: 'server', name: 'x' })
    }
    expect((await launchAnswer(db, inCategory, 'tam', '301')).game?.gameId).toBe('g-1')
    // A player still cannot: the pick is the Mediator's.
    await expect(
      bindPicked(db, places, as('tam'), { gameId: 'g-1', channelId: '300' })
    ).rejects.toThrow('Only the Campaign’s Mediator')
  })
})
