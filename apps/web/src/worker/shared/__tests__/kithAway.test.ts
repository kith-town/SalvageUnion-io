import { describe, expect, test } from 'bun:test'
import { LEAVING } from '../../../rooms/game/units'
import { RoomRefusal } from '../../../rooms/refusal'
import type { GameRoomStub } from '../../roomStubs'
import { bindChannel, launchBinding } from '../channelBindings'
import { gameCall } from '../gameCalls'
import { gameOfInvite, gamesOf, invitePreview, membershipGameIds, membershipOf } from '../games'
import {
  awayAnswer,
  closeIfAway,
  isAway,
  linkedKith,
  membershipsOf,
  shown,
  tellKithGone
} from '../kithAway'
import { publicPage } from '../publicSheets'
import { testDb } from './d1'

/** Games hidden with their Kith.town campaign (kith.md §9): made-up people throughout. */

const GM = 'd-gm'
const PLAYER = 'd-player'
const WHO = { discordId: GM, person: GM, accountId: 'a-gm' }

function world() {
  const db = testDb()
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Other', 'Gale', 1);
    insert into memberships (game_id, discord_id, mediator) values
      ('g1', '${GM}', 1), ('g1', '${PLAYER}', 0), ('g2', '${GM}', 1);
    insert into invites (code, game_id, created_at) values ('CODE1', 'g1', 1), ('CODE2', 'g2', 1);
    insert into kith_links (game_id, kith_campaign_id, linked_at) values ('g1', 'k1', 1);
  `)
  const log: unknown[][] = []
  const owed = new Map([[PLAYER, ['p1']]])
  const broken = { sendHome: false, bay: null as Error | null, meanwhile: async () => {} }
  const deps = {
    db,
    newId: () => 'lease',
    account: (person: string) =>
      ({
        offer: async ({ unitId }: { unitId: string }) => {
          if (broken.bay !== null) throw broken.bay
          return { leaseId: 'lease', unit: { id: unitId } }
        },
        release: async () => void log.push(['left the Training Bay', person]),
        cancel: async () => undefined,
        gamesChanged: async () => void log.push(['told', person])
      }) as never,
    game: (gameId: string) =>
      ({
        sendHome: async () => {
          if (broken.sendHome) throw new Error('mid-move')
          log.push(['sendHome', gameId])
        },
        shownAgain: async () => {
          log.push(['shownAgain', gameId])
          await broken.meanwhile()
        },
        accept: async (parcel: { unit: { id: string } }) =>
          void log.push(['accept', parcel.unit.id]),
        act: async (actor: string, name: string, args: unknown) => {
          if (name === 'returning')
            return { ok: true, value: { moved: owed.get(actor) ?? [], kept: [] } }
          log.push([name, actor, args])
          return { ok: true, value: null }
        }
      }) as unknown as GameRoomStub
  }
  return { db, deps, log, broken }
}

describe('a Kith.town campaign hidden and shown', () => {
  test('hides its Game from every door, and no other', async () => {
    const { db, deps, log } = world()
    expect(await shown({ kithCampaignId: 'k1', shown: false }, deps, 5)).toEqual({ ok: true })
    expect(log).toEqual([['sendHome', 'g1']])
    expect(await isAway(db, 'g1')).toBe(true)
    expect(await isAway(db, 'g2')).toBe(false)
    expect((await gamesOf(db, GM)).map(g => g.gameId)).toEqual(['g2'])
    expect(await membershipOf(db, 'g1', GM)).toBeNull()
    expect(await membershipOf(db, 'g2', GM)).not.toBeNull()
    expect(await gameOfInvite(db, 'CODE1')).toBeNull()
    expect(await gameOfInvite(db, 'CODE2')).toBe('g2')
    expect(await invitePreview(db, 'CODE1')).toEqual(await invitePreview(db, 'NOTHING'))
    // Deleting an account and exporting one still find it.
    expect(await membershipGameIds(db, PLAYER)).toEqual(['g1'])
    // Only its members hear it is hidden, and which of them mediates it.
    expect(await membershipsOf(db, GM)).toEqual([
      { gameId: 'g1', mediator: true, hidden: true },
      { gameId: 'g2', mediator: true, hidden: false }
    ])
    expect(await membershipsOf(db, PLAYER)).toEqual([
      { gameId: 'g1', mediator: false, hidden: true }
    ])
    // No call reaches its room.
    const calls = deps as never
    const refused = {
      ok: false as const,
      refusal: 'That Campaign is hidden with its Kith.town campaign'
    }
    expect(await gameCall('games.get', { gameId: 'g1' }, WHO, calls)).toEqual({
      ok: true,
      value: null
    })
    expect(await gameCall('invites.link', { gameId: 'g1' }, WHO, calls)).toEqual(refused)
    expect(
      await gameCall('entities.move', { kind: 'pilot', appId: 'p9', gameId: 'g1' }, WHO, calls)
    ).toEqual(refused)
  })

  test('a half-made hiding keeps the doors shut, and Kith.town asks again', async () => {
    const { db, deps, broken } = world()
    broken.sendHome = true
    await expect(shown({ kithCampaignId: 'k1', shown: false }, deps)).rejects.toThrow('mid-move')
    expect(await isAway(db, 'g1')).toBe(true)
    broken.sendHome = false
    expect(await shown({ kithCampaignId: 'k1', shown: false }, deps)).toEqual({ ok: true })
  })

  test('shown again, everybody’s units come back and nobody is told of it', async () => {
    const { db, deps, log } = world()
    await shown({ kithCampaignId: 'k1', shown: false }, deps)
    log.length = 0
    expect(await shown({ kithCampaignId: 'k1', shown: true }, deps)).toEqual({ ok: true })
    expect(log).toEqual([
      ['accept', 'p1'],
      ['left the Training Bay', PLAYER],
      ['returned', PLAYER, { moved: ['p1'], quiet: true }],
      ['shownAgain', 'g1'],
      // With no unit to come back, nothing else would tell the Mediator's tabs.
      ['told', GM],
      ['told', PLAYER]
    ])
    expect((await gamesOf(db, GM)).map(g => g.gameId).sort()).toEqual(['g1', 'g2'])
  })

  test('hidden again while it was being shown, it stays hidden and the units go home once more', async () => {
    const { db, deps, log, broken } = world()
    await shown({ kithCampaignId: 'k1', shown: false }, deps, 5)
    broken.meanwhile = async () =>
      void (await shown({ kithCampaignId: 'k1', shown: false }, deps, 5))
    log.length = 0
    expect(await shown({ kithCampaignId: 'k1', shown: true }, deps)).toEqual({ ok: true })
    expect(await isAway(db, 'g1')).toBe(true)
    expect(log.at(-1)).toEqual(['sendHome', 'g1'])
    expect(log.flat()).not.toContain('told')
  })

  test('its Mediator may still delete it, as one half deleted must be', async () => {
    const { db } = world()
    db.sqlite.exec("insert into kith_away (kith_campaign_id, away_at) values ('k1', 1)")
    expect(await awayAnswer(db, 'games.destroy', 'g1')).toBeNull()
    expect(await awayAnswer(db, 'games.update', 'g1')).toMatchObject({ ok: false })
  })

  test('a unit that could not come back just now stays owed, and the doors shut', async () => {
    const { db, deps, log, broken } = world()
    await shown({ kithCampaignId: 'k1', shown: false }, deps)
    log.length = 0
    broken.bay = new Error('Network connection lost.')
    await expect(shown({ kithCampaignId: 'k1', shown: true }, deps)).rejects.toThrow('Network')
    expect(log).toEqual([])
    expect(await isAway(db, 'g1')).toBe(true)
    // Still settling from that try: asked again later.
    broken.bay = new RoomRefusal(LEAVING)
    await expect(shown({ kithCampaignId: 'k1', shown: true }, deps)).rejects.toThrow(LEAVING)
    // Deleted from the Training Bay meanwhile: nothing to wait for.
    broken.bay = new RoomRefusal('That is not in your Training Bay')
    expect(await shown({ kithCampaignId: 'k1', shown: true }, deps)).toEqual({ ok: true })
    expect(await isAway(db, 'g1')).toBe(false)
  })

  test('a unit moved in, or a link made, as it was hidden goes home too', async () => {
    const { deps, log } = world()
    await closeIfAway(deps, 'g1')
    expect(log).toEqual([])
    await shown({ kithCampaignId: 'k1', shown: false }, deps)
    await closeIfAway(deps, 'g1')
    expect(log).toEqual([
      ['sendHome', 'g1'],
      ['sendHome', 'g1']
    ])
  })

  test('its shared sheets are read by nobody, and its channel opens nothing but stays its Mediator’s', async () => {
    const { db, deps } = world()
    db.sqlite.exec(`
      insert into public_sheets (kind, app_id, owner_id, page, preview, room, created_at, updated_at) values
        ('crawler', 'crawler-one', null, '{"a":1}', '{"b":1}', 'game:g1', 1, 1),
        ('crawler', 'crawler-two', null, '{"a":2}', '{"b":2}', 'game:g2', 1, 1),
        ('pilot', 'pilot-one', '${GM}', '{"a":3}', '{"b":3}', 'account:${GM}', 1, 1);
      insert into channel_bindings (channel_id, game_id, bound_by, bound_at) values ('c1', 'g1', '${GM}', 1);
    `)
    const at = { channelId: 'c1', categoryId: null, guildId: null }
    expect(await launchBinding(db, at)).not.toBeNull()
    await shown({ kithCampaignId: 'k1', shown: false }, deps)
    expect(await publicPage(db, 'crawler', 'crawler-one')).toBeNull()
    expect(await publicPage(db, 'crawler', 'crawler-two')).toEqual({ a: 2 })
    expect(await publicPage(db, 'pilot', 'pilot-one')).toEqual({ a: 3 })
    expect(await launchBinding(db, at)).toBeNull()
    // Nor the server's other Campaign, in the hidden one's own channel.
    db.sqlite.exec(`
      update channel_bindings set guild_id = 's1';
      insert into channel_bindings (channel_id, game_id, bound_by, bound_at, guild_id) values ('c2', 'g2', '${GM}', 1, 's1');
    `)
    expect(await launchBinding(db, { ...at, guildId: 's1' })).toBeNull()
    // In a channel nothing is bound to, the server's one Campaign that shows.
    const unbound = { ...at, channelId: 'c9', guildId: 's1' }
    expect((await launchBinding(db, unbound))?.gameId).toBe('g2')
    // Its Mediator may give the channel to another of theirs; nobody else may.
    expect((await bindChannel(db, GM, { channelId: 'c1', gameId: 'g2' })).ok).toBe(true)
  })

  test('told it shows when it was never hidden, nothing moves', async () => {
    const { deps, log } = world()
    expect(await shown({ kithCampaignId: 'k1', shown: true }, deps)).toEqual({ ok: true })
    expect(log).toEqual([])
  })

  test('refuses what is not a campaign', async () => {
    const { deps } = world()
    await expect(shown({ shown: false }, deps)).rejects.toThrow('not a Kith.town campaign')
  })
})

describe('telling Kith.town a Campaign was deleted', () => {
  /** Kith's gateway, refusing the first `misses` asks. */
  function kith(misses = 0) {
    const told: string[] = []
    let left = misses
    const binding = {
      fetch: async (request: Request) => {
        if (left-- > 0) return new Response('away', { status: 503 })
        const { campaignId } = (await request.json()) as { campaignId: string }
        told.push(`${new URL(request.url).pathname} ${campaignId}`)
        return Response.json({ ok: true, outcome: 'none' })
      }
    }
    return { binding: binding as never, told }
  }

  test('says so once its link is gone, trying twice', async () => {
    const { db } = world()
    const id = await linkedKith(db, 'g1')
    expect(id).toBe('k1')
    expect(await linkedKith(db, 'g2')).toBeNull()
    db.sqlite.exec("delete from kith_links where game_id = 'g1'")
    const { binding, told } = kith(1)
    await tellKithGone(binding, db, WHO, id, 0)
    expect(told).toEqual(['/v1/site-campaign-gone k1'])
  })

  test('says nothing while another Game is linked to it, and never throws', async () => {
    const { db } = world()
    const { binding, told } = kith()
    await tellKithGone(binding, db, WHO, 'k1', 0)
    await tellKithGone(binding, db, WHO, null, 0)
    await tellKithGone(undefined, db, WHO, 'k9', 0)
    expect(told).toEqual([])
    const warned = console.warn
    console.warn = () => undefined
    try {
      await tellKithGone(kith(9).binding, db, WHO, 'k9', 0)
    } finally {
      console.warn = warned
    }
  })
})
