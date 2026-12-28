import { describe, expect, test } from 'bun:test'
import { LEAVING } from '../../../rooms/game/units'
import { RoomRefusal } from '../../../rooms/refusal'
import type { GameRoomStub } from '../../roomStubs'
import { bindChannel } from '../channelBindings'
import { gameCall } from '../gameCalls'
import { gameOfInvite, gamesOf, invitePreview, membershipGameIds, membershipOf } from '../games'
import { awayAnswer, isAway, membershipsOf } from '../kithAway'
import { kithOf } from '../kithGames'
import { publicPage } from '../publicSheets'
import { signedIn, testDb } from './d1'
import { person } from './kithed'

/** Games hidden with their Kith.town campaign (kith.md §9): made-up people throughout. */

const GM = 'a-gm'
const PLAYER = 'a-player'
const GM_DISCORD = '111111111111111111'
const PLAYER_DISCORD = '222222222222222222'
const WHO = { discordId: GM_DISCORD, person: GM, accountId: GM }

function world() {
  const db = testDb()
  signedIn(
    db,
    { accountId: GM, discordId: GM_DISCORD, name: 'Gale' },
    { accountId: PLAYER, discordId: PLAYER_DISCORD, name: 'Rae' }
  )
  db.sqlite.exec(`
    insert into games (game_id, name, mediated_by, updated_at) values ('g1', 'Rust', 'Gale', 1), ('g2', 'Other', 'Gale', 1);
    insert into memberships (game_id, discord_id, mediator) values
      ('g1', '${GM}', 1), ('g1', '${PLAYER}', 0), ('g2', '${GM}', 1);
    insert into invites (code, game_id, created_at) values ('CODE1', 'g1', 1), ('CODE2', 'g2', 1);
    insert into kith_campaigns (id, kith_campaign_id, linked_at) values ('g1', 'k1', 1);
  `)
  const log: unknown[][] = []
  const owed = new Map([[PLAYER, ['p1']]])
  const broken = { sendHome: false, bay: null as Error | null, meanwhile: async () => {} }
  const deps = {
    db,
    bot: undefined,
    kith: undefined,
    newId: () => 'lease',
    account: (person: string) =>
      ({
        offer: async ({ unitId }: { unitId: string }) => {
          if (broken.bay !== null) throw broken.bay
          return { leaseId: 'lease', unit: { id: unitId } }
        },
        release: async () => void log.push(['left the Builder', person]),
        cancel: async () => undefined,
        joinedGame: async () => undefined,
        gamesChanged: async () => void log.push(['told', person])
      }) as never,
    game: (gameId: string) =>
      ({
        keep: async () => false,
        republish: async () => ({ sheets: 0, homebrew: 0 }),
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
  const campaigns = kithOf(deps)
  let number = 0
  /** Kith sends the campaign as it is now, hidden or not. */
  const shown = (shows: boolean) =>
    campaigns.calls({ caller: 'kith' }, '').campaign({
      link: 'link-1',
      number: ++number,
      campaignId: 'k1',
      siteCampaignId: 'g1',
      name: 'Rust',
      gm: person(GM_DISCORD),
      players: [person(PLAYER_DISCORD)],
      invite: null,
      channel: null,
      state: 'running',
      shown: shows
    })
  return { db, deps, log, broken, campaigns, shown }
}

describe('a Kith.town campaign hidden and shown', () => {
  test('hides its Game from every door, and no other', async () => {
    const { db, deps, log, shown } = world()
    expect(await shown(false)).toEqual({ number: expect.any(Number) })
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
    const { db, broken, shown } = world()
    broken.sendHome = true
    await expect(shown(false)).rejects.toThrow('mid-move')
    expect(await isAway(db, 'g1')).toBe(true)
    broken.sendHome = false
    expect(await shown(false)).toEqual({ number: expect.any(Number) })
  })

  test('shown again, everybody’s units come back and nobody is told of it', async () => {
    const { db, log, shown } = world()
    await shown(false)
    log.length = 0
    expect(await shown(true)).toEqual({ number: expect.any(Number) })
    expect(log).toEqual([
      ['accept', 'p1'],
      ['left the Builder', PLAYER],
      ['returned', PLAYER, { moved: ['p1'], quiet: true }],
      ['shownAgain', 'g1'],
      // With no unit to come back, nothing else would tell the Mediator's tabs.
      ['told', GM],
      ['told', PLAYER]
    ])
    expect((await gamesOf(db, GM)).map(g => g.gameId).sort()).toEqual(['g1', 'g2'])
  })

  test('hidden again while it was being shown, it stays hidden and the units go home once more', async () => {
    const { db, log, broken, shown } = world()
    await shown(false)
    broken.meanwhile = async () => void (await shown(false))
    log.length = 0
    expect(await shown(true)).toEqual({ number: expect.any(Number) })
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
    const { db, log, broken, shown } = world()
    await shown(false)
    log.length = 0
    broken.bay = new Error('Network connection lost.')
    await expect(shown(true)).rejects.toThrow('Network')
    expect(log).toEqual([])
    expect(await isAway(db, 'g1')).toBe(true)
    // Still settling from that try: asked again later.
    broken.bay = new RoomRefusal(LEAVING)
    await expect(shown(true)).rejects.toThrow(LEAVING)
    // Deleted from the Builder meanwhile: nothing to wait for.
    broken.bay = new RoomRefusal('That is not in your Builder')
    expect(await shown(true)).toEqual({ number: expect.any(Number) })
    expect(await isAway(db, 'g1')).toBe(false)
  })

  test('a unit moved in, or a link made, as it was hidden goes home too', async () => {
    const { log, campaigns, shown } = world()
    await campaigns.closeIfAway('g1')
    expect(log).toEqual([])
    await shown(false)
    await campaigns.closeIfAway('g1')
    expect(log).toEqual([
      ['sendHome', 'g1'],
      ['sendHome', 'g1']
    ])
  })

  test('its shared sheets are read by nobody, and its channel stays its Mediator’s', async () => {
    const { db, shown } = world()
    db.sqlite.exec(`
      insert into public_sheets (kind, app_id, owner_id, page, preview, room, created_at, updated_at) values
        ('crawler', 'crawler-one', null, '{"a":1}', '{"b":1}', 'game:g1', 1, 1),
        ('crawler', 'crawler-two', null, '{"a":2}', '{"b":2}', 'game:g2', 1, 1),
        ('pilot', 'pilot-one', '${GM}', '{"a":3}', '{"b":3}', 'account:${GM}', 1, 1);
      insert into channel_bindings (channel_id, game_id, bound_by, bound_at) values ('c1', 'g1', '${GM}', 1);
    `)
    await shown(false)
    expect(await publicPage(db, 'crawler', 'crawler-one')).toBeNull()
    expect(await publicPage(db, 'crawler', 'crawler-two')).toEqual({ a: 2 })
    expect(await publicPage(db, 'pilot', 'pilot-one')).toEqual({ a: 3 })
    db.sqlite.exec(`
      insert into channel_bindings (channel_id, game_id, bound_by, bound_at) values ('c2', 'g2', '${GM}', 1);
    `)
    // Its Mediator may give the channel to another of theirs; nobody else may.
    expect((await bindChannel(db, GM, { channelId: 'c1', gameId: 'g2' })).ok).toBe(true)
  })

  test('told it shows when it was never hidden, nothing moves', async () => {
    const { log, shown } = world()
    expect(await shown(true)).toEqual({ number: expect.any(Number) })
    expect(log).toEqual([])
  })
})
