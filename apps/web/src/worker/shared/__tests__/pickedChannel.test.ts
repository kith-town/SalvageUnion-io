import { describe, expect, it } from 'bun:test'
import type { BotRelay } from 'game-domain/botWire'
import { BOT_RELAY_PLACES_PATH } from 'game-domain/botWire'
import { gameBindingView } from '../channelBindings'
import {
  bindablePlaces,
  bindPicked,
  DISCORD_DID_NOT_ANSWER,
  NOT_YOURS_TO_BIND
} from '../pickedChannel'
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

/** A caller by both names: the rooms' and Discord's. */
const as = (person: string) => ({ discordId: '111', person })

describe('binding a channel picked on the site', () => {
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
    expect(await gameBindingView(db, 'g-1')).toMatchObject({
      channelId: '300',
      channelName: 'rolls'
    })
    // A player still cannot: the pick is the Mediator's.
    await expect(
      bindPicked(db, places, as('tam'), { gameId: 'g-1', channelId: '300' })
    ).rejects.toThrow('Only the Campaign’s Mediator')
  })
})
