import { describe, expect, test } from 'bun:test'
import type { CampaignCopy } from 'kithtown/client'
import type { Caller } from '../gameCalls'
import { invitePreview } from '../games'
import { KITH_BOT } from './gameWorld'
import { CHANNEL, GM, KIT, LOCAL, linked, person, RAE, who, world } from './kithed'

/** This site's half of the campaigns Kith.town keeps (kith.md §11); the rest is the kit's to test: made-up people throughout. */

const rae = person(RAE.discordId)
const kit = person(KIT.discordId)

describe('a copy from Kith.town', () => {
  test('sets the name and the crew here, whole', async () => {
    const { send, here, gameId, notesOf } = await linked()
    expect(await send({ name: 'Iron Coast', players: [rae, kit] })).toEqual({ number: 2 })
    const both = [KIT.person, RAE.person]
    expect(await here(gameId)).toEqual({
      name: 'Iron Coast',
      gm: GM.person,
      players: both,
      room: { gm: GM.person, players: both }
    })
    expect(notesOf(RAE.person).has(gameId)).toBe(true)
    await send({ players: [kit] })
    expect(await here(gameId)).toMatchObject({
      players: [KIT.person],
      room: { players: [KIT.person] }
    })
  })

  test('changes nothing when it is an older one, or comes twice', async () => {
    const { calls, send, here, kith, copy, gameId } = await linked()
    const newer = await send({ name: 'Iron Coast', players: [rae] })
    const now = await here(gameId)
    expect(await calls.campaign({ ...copy, name: 'Old', players: [kit] })).toEqual(newer)
    expect(await calls.campaign(kith.state.copy as CampaignCopy)).toEqual(newer)
    expect(await here(gameId)).toEqual(now)
  })

  test('is written again when it was cut short, until all of it is', async () => {
    const { campaigns, calls, game, send, here, kith, gameId } = await linked()
    const room = game(gameId)
    const { keep } = room
    room.keep = async () => {
      throw new Error('room down')
    }
    await expect(send({ name: 'Iron Coast', players: [rae] })).rejects.toThrow('room down')
    const cut = await campaigns.held(gameId)
    expect(cut?.settled).toBeLessThan(cut?.number ?? 0)
    room.keep = keep
    expect(await calls.campaign(kith.state.copy as CampaignCopy)).toEqual({ number: 2 })
    expect(await here(gameId)).toMatchObject({
      name: 'Iron Coast',
      room: { players: [RAE.person] }
    })
    expect((await campaigns.held(gameId))?.settled).toBe(2)
  })

  test('gives one place to somebody with two accounts here', async () => {
    const { db, send, here, signUp, gameId } = await linked()
    signUp(who('rae2', '444444444444444444'))
    db.sqlite.exec("update accounts set central_id = 'kith:k9' where account_id = 'acct-rae2'")
    await send({ players: [person(RAE.discordId, { accountId: 'k9' })] })
    expect((await here(gameId))?.players).toHaveLength(1)
  })

  test('lists somebody with no account here by name, and has them in once they sign in', async () => {
    const { campaigns, ask, send, here, signUp, gameId } = await linked([rae])
    const LEE: Caller = who('lee', '555555555555555555')
    await send({ players: [rae, person(LEE.discordId, { name: 'Lee' })] })
    expect((await here(gameId))?.players).toEqual([RAE.person])
    const waiting = [{ person: `p${LEE.discordId}`, name: 'Lee' }]
    expect(await ask(GM, 'games.waiting', { gameId })).toEqual(waiting)
    expect(await ask(RAE, 'games.waiting', { gameId })).toEqual(waiting)
    // Nobody outside it is told who is in it.
    expect(await ask(KIT, 'games.waiting', { gameId })).toEqual([])
    signUp(LEE)
    expect(await ask(LEE, 'games.listMine', {})).toMatchObject([{ _id: gameId }])
    expect((await here(gameId))?.players).toEqual([LEE.person, RAE.person])
    expect(await ask(GM, 'games.waiting', { gameId })).toEqual([])
    await campaigns.comeIn(LEE.accountId)
    expect((await here(gameId))?.players).toEqual([LEE.person, RAE.person])
  })

  test('has somebody new in their other Campaigns though one can’t be settled', async () => {
    const { calls, signUp, call, copy, gameId, db, game } = await linked()
    const NEW = who('new', '444444444444444444')
    const other = (await call('games.create', { name: 'Hollow' }, KIT)) as string
    const players = [person(NEW.discordId)]
    const more = { ...copy, number: copy.number + 9, players }
    await calls.campaign(more)
    db.sqlite
      .query('update kith_campaigns set kith_campaign_id = null, link = null where id = ?')
      .run(other)
    const gm = person(KIT.discordId)
    const theirs = { link: 'link-2', campaignId: 'other', siteCampaignId: other, gm }
    await calls.campaign({ ...more, ...theirs })
    signUp(NEW)
    game(gameId).keep = async () => {
      throw new Error('in transit')
    }
    const list = (await call('games.listMine', {}, NEW)) as { id: string }[]
    expect(list).toHaveLength(1)
  })

  test('leaves the place of somebody Kith.town can have no name for', async () => {
    const { game, ask, send, here, gameId } = await linked([rae])
    const code = await game(gameId).act(GM.person, 'inviteCode', undefined as never)
    await game(gameId).republish()
    await ask(LOCAL, 'invites.redeem', { code: code.ok ? code.value : '' })
    expect((await here(gameId))?.players).toEqual([LOCAL.person, RAE.person])
    await send({ players: [] })
    expect((await here(gameId))?.players).toEqual([LOCAL.person])
  })

  test('says a Campaign is gone when there is none here, or it is on another one', async () => {
    const { campaigns, calls, copy, call, gameId } = await linked()
    expect(await calls.campaign({ ...copy, siteCampaignId: 'nope', number: 9 })).toEqual({
      gone: true
    })
    // Linked to one campaign on Kith.town, another never changes it.
    expect(await calls.campaign({ ...copy, campaignId: 'c2', number: 9, name: 'Theirs' })).toEqual({
      gone: true
    })
    expect((await campaigns.held(gameId))?.copy.name).toBe('Marlowe')
    await call('games.destroy', { gameId }, GM)
    expect(await calls.campaign({ ...copy, number: 9 })).toEqual({ gone: true })
    await expect(calls.campaign({ ...copy, name: 4 as never })).rejects.toThrow('not a copy')
  })

  test('ends the Campaign’s own invite with the Kith.town one it changes', async () => {
    const { db, game, send, copy, gameId } = await linked()
    const room = game(gameId)
    const own = await room.act(GM.person, 'inviteCode', undefined as never)
    await room.republish()
    const opens = async (code: string | null) => (await invitePreview(db, code ?? '')) !== null
    const code = own.ok ? own.value : ''
    expect([await opens(code), await opens(copy.invite)]).toEqual([true, true])
    await send({ name: 'Iron Coast' })
    expect(await opens(code)).toBe(true)
    const next = 'a-New-code-of-kith-town'
    await send({ invite: next })
    expect(await Promise.all([code, copy.invite, next].map(opens))).toEqual([false, false, true])
    // Kith's codes are told apart by case.
    expect(await opens(next.toUpperCase())).toBe(false)
  })

  test('never touches the channel bound here for rolls', async () => {
    const { db, call, send, gameId } = await linked()
    await call('channelBindings.bindPicked', { gameId, channelId: 'c-war' }, GM)
    const channels = () =>
      db.sqlite.query('select channel_id as id, from_kith as kith from channel_bindings').all()
    await send({ channel: CHANNEL })
    expect(channels()).toEqual(
      expect.arrayContaining([
        { id: 'c-war', kith: 0 },
        { id: CHANNEL.channelId, kith: 1 }
      ])
    )
    await send({ channel: null })
    expect(channels()).toEqual([{ id: 'c-war', kith: 0 }])
  })

  test('is not taken once Kith.town has let the Campaign go, however late it comes', async () => {
    const { campaigns, calls, copy, gameId } = await linked()
    await campaigns.letGo(gameId)
    expect(await calls.campaign({ ...copy, number: 9 })).toEqual({ gone: true })
    // Linked again, by another link, it is.
    expect(await calls.campaign({ ...copy, link: 'another', number: 10 })).toEqual({ number: 10 })
  })

  test('hides the Campaign while it is hidden there', async () => {
    const { ask, send } = await linked()
    const listed = async () => ((await ask(GM, 'games.listMine', {})) as unknown[]).length
    await send({ shown: false })
    expect(await listed()).toBe(0)
    await send({ shown: true })
    expect(await listed()).toBe(1)
  })

  test('hands the Campaign to a new GM, its old one a player', async () => {
    const { send, here, gameId } = await linked([rae])
    const gm = person(GM.discordId)
    await send({ gm: rae, players: [gm] })
    expect(await here(gameId)).toMatchObject({
      gm: RAE.person,
      players: [GM.person],
      room: { gm: RAE.person, players: [GM.person] }
    })
    await send({ gm, players: [rae] })
    expect(await here(gameId)).toMatchObject({ gm: GM.person, players: [RAE.person] })
  })

  test('makes a GM with no account here one', async () => {
    const { db, send, here, gameId } = await linked()
    await send({ gm: person('666666666666666666', { name: 'Ash' }), players: [] })
    const gm = (await here(gameId))?.gm ?? ''
    const row = db.sqlite.query('select discord_id as id from accounts where account_id = ?')
    expect(row.get(gm)).toEqual({ id: '666666666666666666' })
  })
})

describe('Kith.town asking to link', () => {
  const ask = { kithCampaignId: 'c7', name: 'Dusk', gm: person(GM.discordId) }

  test('says what is here of the Campaign it names', async () => {
    // Not linked yet: nothing here has asked Kith.
    const w = world()
    const gameId = (await w.ask(GM, 'games.create', { name: 'Marlowe' })) as string
    const code = await w.ask(GM, 'invites.link', { gameId })
    await w.ask(RAE, 'invites.redeem', { code })
    const known = {
      ok: true as const,
      siteCampaignId: gameId,
      name: 'Marlowe',
      url: `https://salvageunion.io/campaigns/${gameId}`,
      takes: null,
      players: [{ person: RAE.discordId, name: 'rae' }]
    }
    expect(await w.calls.link({ ...ask, siteCampaignId: gameId })).toEqual(known)
    // Named or not, it is the same one from then on.
    expect(await w.calls.link(ask)).toEqual(known)
  })

  test('makes one for a campaign that is new here', async () => {
    const { calls, here } = world()
    const made = await calls.link(ask)
    expect(made).toMatchObject({ name: 'Dusk', takes: null, players: [] })
    expect(await here(made.ok ? made.siteCampaignId : '')).toMatchObject({
      gm: GM.person,
      name: 'Dusk'
    })
    expect(await calls.link({ ...ask, name: '' })).toMatchObject({ ok: false })
  })
})

describe('the nightly check', () => {
  test('finds nothing when all is as Kith.town has it, or it is away', async () => {
    const { campaigns, kith, send } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    expect(await campaigns.check()).toBe(0)
    kith.state.up = false
    expect(await campaigns.check()).toBe(0)
  })

  test('puts right what differs, and counts it', async () => {
    const { campaigns, game, kith, send, here, copy, gameId } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    await game(gameId).dismiss(RAE.person, RAE.person)
    expect(await campaigns.check()).toBe(1)
    expect((await here(gameId))?.players).toEqual([RAE.person])
    // One that never got here.
    kith.state.copy = { ...copy, number: 8, name: 'Dusk', players: [rae] }
    expect(await campaigns.check()).toBe(1)
    expect((await here(gameId))?.name).toBe('Dusk')
    // Linked no more, it is this site's own.
    kith.state.copy = null
    expect(await campaigns.check()).toBe(1)
    expect(await campaigns.linkOf(gameId)).toBeNull()
    expect(await campaigns.check()).toBe(0)
  })
})

describe('Kith.town’s Discord channel', () => {
  const on = (channelId: string) => ({ channel: { ...CHANNEL, channelId } })
  const FIRST = on('222222222222222222')
  const NEXT = on('333333333333333333')

  /** A linked Game, and the channel Kith gave each here. */
  async function bound(bot?: { fetch(): Promise<Response> }) {
    const w = await linked([], bot)
    const kiths = (id = w.gameId) =>
      w.db.sqlite
        .query('select channel_id from channel_bindings where game_id = ? and from_kith = 1')
        .values(id)
        .flat()[0] ?? null
    const rolls = () => w.call('channelBindings.current', { gameId: w.gameId }, GM)
    const pick = (channelId: string, gameId = w.gameId) =>
      w.call('channelBindings.bindPicked', { gameId, channelId }, GM)
    return { ...w, kiths, rolls, pick }
  }

  test('is the Campaign’s, beside one bound by hand; rolls wait for that one', async () => {
    const { send, kiths, rolls, pick } = await bound()
    await send(FIRST)
    expect(kiths()).toBe('222222222222222222')
    expect(await rolls()).toBeNull()
    await pick('c-war')
    expect([kiths(), await rolls()]).toMatchObject(['222222222222222222', { channelId: 'c-war' }])
    // Kith.town's own bound by hand takes both; bound elsewhere again, it is Kith.town's again.
    await pick('222222222222222222')
    expect(kiths()).toBeNull()
    await pick('c-war')
    expect([kiths(), await rolls()]).toMatchObject(['222222222222222222', { channelId: 'c-war' }])
  })

  test('changing to the one bound by hand leaves the Campaign that one alone', async () => {
    const { send, kiths, pick, campaigns, gameId } = await bound()
    await send(FIRST)
    await pick('333333333333333333')
    await send(NEXT)
    expect(kiths()).toBeNull()
    // Off Kith.town, the one it leaves is released, not kept for news.
    await campaigns.letGo(gameId)
    await pick('222222222222222222')
    expect(kiths()).toBeNull()
  })

  test('is bound as the Mediator’s page opens once somebody’s solo play lets go of it', async () => {
    const { ask, db, send, kiths, gameId } = await bound()
    db.sqlite
      .query('insert into channel_bindings (channel_id, bound_by, bound_at) values (?, ?, 1)')
      .run('222222222222222222', KIT.person)
    await send({ ...FIRST, players: [rae] })
    expect(kiths()).toBeNull()
    db.sqlite.exec(`delete from channel_bindings;
      update kith_campaigns set channel_tried_at = 0`)
    // A player looking binds nothing.
    await ask(RAE, 'kith.table', { gameId })
    expect(kiths()).toBeNull()
    await ask(GM, 'kith.table', { gameId })
    expect(kiths()).toBe('222222222222222222')
  })

  test('is shared with another Campaign, which keeps it as this one lets go', async () => {
    const { call, send, kiths, pick, db } = await bound()
    const other = (await call('games.create', { name: 'Other' }, GM)) as string
    await pick('222222222222222222', other)
    await send(FIRST)
    expect(kiths()).toBe('222222222222222222')
    await send(NEXT)
    expect(kiths()).toBe('333333333333333333')
    expect(
      db.sqlite.query('select channel_id from channel_bindings where game_id = ?').values(other)
    ).toEqual([['222222222222222222']])
  })

  test('is not bound where the bot says the Mediator can’t see it', async () => {
    const { send, kiths } = await bound({ fetch: async () => Response.json({ servers: [] }) })
    await send(FIRST)
    expect(kiths()).toBeNull()
  })

  test('while the bot is asked, one picked by hand stays and an unlink binds nothing', async () => {
    for (const meanwhile of ['pick', 'unlink'] as const) {
      let asked: (() => Promise<unknown>) | null = null
      const slow = {
        fetch: async () => {
          const first = asked
          asked = null
          await first?.()
          return KITH_BOT.fetch()
        }
      }
      const { campaigns, send, kiths, rolls, pick, gameId } = await bound(slow)
      asked = () => (meanwhile === 'pick' ? pick('c-war') : campaigns.letGo(gameId))
      await send(FIRST)
      expect(kiths()).toBe(meanwhile === 'pick' ? '222222222222222222' : null)
      expect(await rolls()).toEqual(
        meanwhile === 'pick' ? expect.objectContaining({ channelId: 'c-war' }) : null
      )
    }
  })
})
