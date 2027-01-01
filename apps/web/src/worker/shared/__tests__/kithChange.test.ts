import { describe, expect, test } from 'bun:test'
import { CampaignRefusal } from 'kithtown/kith/worker'
import { pilotFixture } from '../../../components/__tests__/fixtures'
import type { AccountDeletionDeps } from '../accountDeletion'
import { handOn } from '../accountDeletion'
import type { Caller } from '../gameCalls'
import { KITH_WORDS } from '../kithWords'
import { GM, KIT, LOCAL, linked, person, RAE, who, world } from './kithed'

/** Changing a Campaign, on Kith.town first where it is linked (kith.md §11): made-up people throughout. */

/** A linked Game with Rae in it, and each change to it as whoever makes it. */
async function changing() {
  const w = await linked([person(RAE.discordId)])
  const { gameId, copy, ask } = w
  const change = {
    join: () => ask(KIT, 'invites.redeem', { code: copy.invite }),
    leave: () => ask(RAE, 'games.removeMember', { gameId }),
    remove: () => ask(GM, 'games.removeMember', { gameId, userId: RAE.person }),
    rename: () => ask(GM, 'games.update', { gameId, name: ' Iron Coast ' }),
    handOver: () => ask(GM, 'games.setMediator', { gameId, userId: RAE.person, mediator: true }),
    invite: () => ask(GM, 'invites.reset', { gameId }),
    delete: () => ask(GM, 'games.destroy', { gameId })
  }
  const last = () => w.kith.state.changes.at(-1)
  return { ...w, change, last }
}

/** Kith.town away, in the kit's words. */
const AWAY = new CampaignRefusal('away').message
const refused = (why: string) => ({ refused: why })

describe('a change to a Campaign on Kith.town', () => {
  test('is asked for there, as whoever makes it, and shows here at once', async () => {
    const { ask, change, last, here, copy, kith, gameId } = await changing()
    expect(await change.join()).toEqual({ kind: 'joined', gameId })
    expect(last()).toEqual({ viewer: KIT.discordId, body: { change: 'join', invite: copy.invite } })
    const both = [KIT.person, RAE.person]
    expect(await here(gameId)).toMatchObject({ players: both, room: { players: both } })
    // In it already, following the link again asks for nothing.
    const asked = kith.state.changes.length
    expect(await change.join()).toEqual({ kind: 'already', gameId })
    expect(kith.state.changes).toHaveLength(asked)

    await change.leave()
    expect(last()).toEqual({ viewer: RAE.discordId, body: { change: 'leave' } })
    expect((await here(gameId))?.players).toEqual([KIT.person])

    await change.rename()
    expect(last()).toEqual({
      viewer: GM.discordId,
      body: { change: 'rename', name: 'Iron Coast' }
    })
    expect((await here(gameId))?.name).toBe('Iron Coast')

    const invite = await change.invite()
    expect(last()?.body).toEqual({ change: 'new-invite', replaces: copy.invite })
    expect(invite).not.toBe(copy.invite)
    expect(invite).toBe(kith.state.copy?.invite)
    expect(await ask(GM, 'invites.link', { gameId })).toBe(invite)

    await change.delete()
    expect(last()?.body).toEqual({ change: 'delete' })
    expect(await here(gameId)).toBeNull()
  })

  test('hands it over there, by their name on Kith.town', async () => {
    const { change, last, here, gameId } = await changing()
    await change.handOver()
    expect(last()?.body).toEqual({ change: 'hand-over', person: `p${RAE.discordId}` })
    expect(await here(gameId)).toMatchObject({
      gm: RAE.person,
      players: [GM.person],
      room: { gm: RAE.person }
    })
  })

  test('takes a player off by their name there, with an account here or not', async () => {
    const { ask, change, last, here, send, gameId } = await changing()
    await change.remove()
    expect(last()?.body).toEqual({ change: 'remove', person: `p${RAE.discordId}` })
    expect((await here(gameId))?.players).toEqual([])
    const lee = person('555555555555555555')
    await send({ players: [lee] })
    await ask(GM, 'games.removeMember', { gameId, userId: lee.person })
    expect(last()?.body).toEqual({ change: 'remove', person: lee.person })
    expect(await ask(GM, 'games.waiting', { gameId })).toEqual([])
  })

  test('takes the Campaign’s own invite from before it was linked', async () => {
    const { campaigns, ask, kith, here } = world()
    const gameId = (await ask(GM, 'games.create', { name: 'Marlowe' })) as string
    const code = await ask(GM, 'invites.link', { gameId })
    expect(await campaigns.link(gameId)).toBe('linked')
    expect(await ask(RAE, 'invites.redeem', { code })).toEqual({ kind: 'joined', gameId })
    expect(kith.state.changes).toEqual([{ viewer: RAE.discordId, body: { change: 'join' } }])
    expect((await here(gameId))?.players).toEqual([RAE.person])
  })

  test('changes nothing while Kith.town is away, and says so', async () => {
    const { change, here, kith, gameId } = await changing()
    const before = await here(gameId)
    kith.state.up = false
    for (const [name, make] of Object.entries(change))
      expect([name, await make()]).toEqual([name, refused(AWAY)])
    expect(await here(gameId)).toEqual(before)
    kith.state.up = true
    await change.leave()
    expect((await here(gameId))?.players).toEqual([])
  })

  test('leaves everything else working meanwhile', async () => {
    const { ask, game, kith, gameId } = await changing()
    kith.state.up = false
    expect(await ask(RAE, 'games.listMine', {})).toMatchObject([{ _id: gameId, name: 'Marlowe' }])
    expect(await ask(RAE, 'games.get', { gameId })).toMatchObject({ name: 'Marlowe' })
    expect(await ask(RAE, 'kith.table', { gameId })).toMatchObject({ why: 'away' })
    await ask(GM, 'games.update', { gameId, description: 'The bridge burns.' })
    expect(await ask(GM, 'games.get', { gameId })).toMatchObject({
      description: 'The bridge burns.'
    })
    const made = await game(gameId).act(RAE.person, 'createUnit', {
      id: 'p1',
      kind: 'pilot',
      body: pilotFixture({ id: 'p1', name: 'Brick' })
    } as never)
    expect(made.ok).toBe(true)
    expect(await ask(GM, 'invites.link', { gameId })).toBe(kith.state.copy?.invite)
  })

  test('changes nothing when Kith.town says no, or never finished answering', async () => {
    const { change, here, kith, gameId } = await changing()
    const before = await here(gameId)
    const { fetch } = kith.binding
    const answer = (status: number, code: string) => {
      kith.binding.fetch = async () =>
        Response.json({ error: { code, message: 'That campaign has ended.' } }, { status })
    }
    answer(409, 'conflict')
    expect(await change.join()).toEqual(refused('That campaign has ended.'))
    answer(500, 'internal')
    expect(await change.join()).toMatchObject({ refused: expect.any(String) })
    expect(await here(gameId)).toEqual(before)
    kith.binding.fetch = fetch
    expect(await change.join()).toEqual({ kind: 'joined', gameId })
  })

  test('seats somebody Kith.town has on it already, whose account here is new', async () => {
    const { change, game, kith, here, gameId } = await changing()
    await change.join()
    await game(gameId).dismiss(KIT.person, KIT.person)
    await game(gameId).republish()
    // Kith changes nothing, and answers the copy held here.
    const same = kith.state.copy
    kith.binding.fetch = async () => Response.json({ outcome: 'done', copy: same })
    expect(await change.join()).toEqual({ kind: 'joined', gameId })
    expect((await here(gameId))?.players).toContain(KIT.person)
  })

  test('says so when they are on its waiting list', async () => {
    const { change, kith, here, copy, gameId } = await changing()
    const number = (kith.state.copy?.number ?? 0) + 1
    const listed = { ...copy, players: [person(RAE.discordId)], number }
    kith.binding.fetch = async () => Response.json({ outcome: 'waitlisted', copy: listed })
    expect(await change.join()).toEqual(refused(KITH_WORDS.waitlisted))
    expect((await here(gameId))?.players).toEqual([RAE.person])
  })

  test('says so when Kith.town takes no new players', async () => {
    const { ask, send, gameId } = await changing()
    await send({ invite: null })
    expect(await ask(GM, 'invites.link', { gameId })).toEqual(refused(KITH_WORDS.noInvite))
  })

  test('never asks what the Campaign itself refuses', async () => {
    const { ask, kith, here, gameId } = await changing()
    const before = await here(gameId)
    const asked = kith.state.asks.length
    for (const [name, args] of [
      ['games.update', { gameId, name: 'Mine' }],
      ['games.setMediator', { gameId, userId: RAE.person, mediator: true }],
      ['games.removeMember', { gameId, userId: GM.person }],
      ['invites.reset', { gameId }],
      ['invites.link', { gameId }],
      ['games.destroy', { gameId }]
    ] as const)
      expect([name, await ask(RAE, name, args)]).toEqual([
        name,
        refused(expect.any(String) as never)
      ])
    // Its Mediator hands it over before they leave.
    expect(await ask(GM, 'games.removeMember', { gameId })).toMatchObject({
      refused: expect.any(String)
    })
    expect(kith.state.asks).toHaveLength(asked)
    expect(await here(gameId)).toEqual(before)
  })

  test('is this site’s own again once Kith.town has let it go', async () => {
    const { change, kith, here, gameId } = await changing()
    kith.state.copy = null
    expect(await change.rename()).toMatchObject({ refused: expect.any(String) })
    expect((await here(gameId))?.name).toBe('Marlowe')
    await change.rename()
    expect((await here(gameId))?.name).toBe('Iron Coast')
    await change.delete()
    expect(await here(gameId)).toBeNull()
  })

  test('links one from before copies first', async () => {
    const { db, change, copy, kith, here, gameId } = await changing()
    db.sqlite.exec('update kith_campaigns set link = null, copy = null, number = 0, settled = 0')
    kith.state.up = false
    expect(await change.leave()).toEqual(refused(AWAY))
    expect((await here(gameId))?.players).toEqual([RAE.person])
    kith.state.up = true
    // Named by the campaign it is linked to already, which the fake takes only for one picked.
    const real = kith.binding.fetch
    kith.binding.fetch = async (request: Request) => {
      if (request.method !== 'POST' || !request.url.endsWith('/site-campaigns'))
        return real(request)
      const { campaignId, ...rest } = (await request.json()) as Record<string, unknown>
      expect(campaignId).toBe(copy.campaignId)
      const { url, method, headers } = request
      return real(new Request(url, { method, headers, body: JSON.stringify(rest) }))
    }
    // Kith.town's own are higher than any it sent before.
    if (kith.state.copy) kith.state.copy = { ...kith.state.copy, number: 7 }
    await change.rename()
    expect((await here(gameId))?.name).toBe('Iron Coast')
  })

  test('never renames or hands over one that somebody else runs there', async () => {
    const { db, ask, change, kith, here, gameId } = await changing()
    db.sqlite.exec('update kith_campaigns set link = null, copy = null, number = 0, settled = 0')
    const real = kith.binding.fetch
    let seen = true
    let runs = false
    kith.binding.fetch = async (request: Request) => {
      if (request.method === 'POST')
        return Response.json({ error: { code: 'conflict', message: 'No.' } }, { status: 409 })
      if (seen) {
        const text = await (await real(request)).text()
        return new Response(text.replace('"canEdit":true', `"canEdit":${runs}`))
      }
      return Response.json({ error: { code: 'not_found', message: 'No.' } }, { status: 404 })
    }
    expect(await change.rename()).toEqual(refused(KITH_WORDS.theirs))
    const over = { gameId, userId: RAE.person, mediator: true }
    expect(await ask(GM, 'games.setMediator', over)).toEqual(refused(KITH_WORDS.theirs))
    expect(await here(gameId)).toMatchObject({ name: 'Marlowe', gm: GM.person })
    // Their own there, only not linked just now, is never said to be somebody else's.
    runs = true
    expect(await change.rename()).not.toEqual(refused(KITH_WORDS.theirs))
    expect(await here(gameId)).toMatchObject({ name: 'Marlowe' })
    // One nobody can see there is gone, and its name is this site's again.
    seen = false
    await change.rename()
    expect((await here(gameId))?.name).toBe('Iron Coast')
  })

  test('lets a player leave one that has ended there, and stay off it', async () => {
    const { change, here, send, kith, gameId } = await changing()
    await send({ state: 'ended' })
    const asked = kith.state.changes.length
    await change.leave()
    expect(kith.state.changes).toHaveLength(asked)
    expect((await here(gameId))?.players).toEqual([])
    // The copy still has them on it, with somebody who joined as it ended.
    await send({ state: 'ended', players: [person(RAE.discordId), person(KIT.discordId)] })
    expect((await here(gameId))?.players).toEqual([KIT.person])
  })

  test('never shows the link it just ended', async () => {
    const { ask, db, gameId } = await changing()
    db.sqlite.exec(
      `create trigger full before update of number on kith_campaigns begin select raise(abort, 'full'); end`
    )
    expect(await ask(GM, 'invites.reset', { gameId })).toEqual(refused(KITH_WORDS.behindInvite))
  })

  test('lets in somebody Kith.town has no name for, here alone', async () => {
    const { ask, copy, here, kith, gameId } = await changing()
    const asked = kith.state.changes.length
    expect(await ask(LOCAL, 'invites.redeem', { code: copy.invite })).toEqual({
      kind: 'joined',
      gameId
    })
    expect((await here(gameId))?.players).toEqual([LOCAL.person, RAE.person])
    await ask(LOCAL, 'games.removeMember', { gameId })
    expect((await here(gameId))?.players).toEqual([RAE.person])
    expect(kith.state.changes).toHaveLength(asked)
  })
})

describe('a Campaign that is not on Kith.town', () => {
  test('changes here alone, and only a hand-over asks for it to be there', async () => {
    const { ask, here, kith } = world()
    const gameId = (await ask(GM, 'games.create', { name: 'Marlowe' })) as string
    kith.state.up = false
    kith.state.asks.length = 0
    const code = await ask(GM, 'invites.link', { gameId })
    for (const one of [RAE, KIT])
      expect(await ask(one, 'invites.redeem', { code })).toEqual({ kind: 'joined', gameId })
    await ask(RAE, 'games.removeMember', { gameId })
    await ask(GM, 'games.removeMember', { gameId, userId: KIT.person })
    expect((await here(gameId))?.players).toEqual([])
    const next = await ask(GM, 'invites.reset', { gameId })
    expect(next).not.toBe(code)
    expect(await ask(RAE, 'invites.redeem', { code })).toEqual(refused(KITH_WORDS.badInvite))
    await ask(RAE, 'invites.redeem', { code: next })
    await ask(GM, 'games.update', { gameId, name: 'Iron Coast' })
    expect(kith.state.asks).toEqual([])
    // Its new Mediator may be who Kith.town can keep it for.
    await ask(GM, 'games.setMediator', { gameId, userId: RAE.person, mediator: true })
    expect(kith.state.asks).toEqual(['POST /v1/site-campaigns'])
    expect(await here(gameId)).toMatchObject({
      name: 'Iron Coast',
      gm: RAE.person,
      players: [GM.person]
    })
    await ask(RAE, 'games.destroy', { gameId })
    expect(await here(gameId)).toBeNull()
  })
})

describe('a Campaign from before it had one Mediator', () => {
  test('is every Mediator’s to look at and hand over', async () => {
    const { db, ask, here } = world()
    const gameId = (await ask(GM, 'games.create', { name: 'Marlowe' })) as string
    await ask(RAE, 'invites.redeem', { code: await ask(GM, 'invites.link', { gameId }) })
    db.sqlite.exec('update memberships set mediator = 1')
    expect(await ask(RAE, 'kith.table', { gameId })).toMatchObject({ table: null })
    await ask(GM, 'games.setMediator', { gameId, userId: RAE.person, mediator: true })
    expect(await here(gameId)).toMatchObject({ gm: RAE.person, players: [GM.person] })
  })
})

describe('a Campaign as it is linked', () => {
  test('goes from Kith.town too when it is deleted while Kith.town answers', async () => {
    const { campaigns, ask, call, kith, db } = world()
    const gameId = (await ask(GM, 'games.create', { name: 'Marlowe' })) as string
    const { fetch } = kith.binding
    kith.binding.fetch = async request => {
      const answer = await fetch(request)
      if (new URL(request.url).pathname === '/v1/site-campaigns' && request.method === 'POST')
        await call('games.destroy', { gameId }, GM)
      return answer
    }
    expect(await campaigns.link(gameId, { retry: null })).toBe('alone')
    expect(kith.state.changes).toEqual([{ viewer: GM.discordId, body: { change: 'delete' } }])
    expect(
      db.sqlite.query('select 1 from kith_campaigns where kith_campaign_id is not null').all()
    ).toEqual([])
  })

  test('keeps a name given while Kith.town answers', async () => {
    const { campaigns, ask, kith, here } = world()
    const gameId = (await ask(GM, 'games.create', { name: 'Marlowe' })) as string
    const { fetch } = kith.binding
    kith.binding.fetch = async request => {
      const answer = await fetch(request)
      if (new URL(request.url).pathname === '/v1/site-campaigns' && request.method === 'POST')
        await ask(GM, 'games.update', { gameId, name: 'Iron Coast' })
      return answer
    }
    expect(await campaigns.link(gameId)).toBe('linked')
    expect(kith.state.copy?.name).toBe('Iron Coast')
    expect((await here(gameId))?.name).toBe('Iron Coast')
  })
})

describe('deleting an account', () => {
  const letGo = (w: Awaited<ReturnType<typeof changing>>, one: Caller, ...others: string[]) =>
    handOn(w.deps as AccountDeletionDeps, one, [w.gameId, ...others])

  test('hands the Campaigns it runs to a player there, and waits while Kith.town is away', async () => {
    const w = await changing()
    w.kith.state.up = false
    await expect(letGo(w, GM)).rejects.toThrow(AWAY)
    // Somebody who runs none has nothing to wait for.
    await letGo(w, RAE)
    w.kith.state.up = true
    await letGo(w, GM)
    expect(await w.here(w.gameId)).toMatchObject({ gm: RAE.person, players: [GM.person] })
    expect(w.last()?.body).toEqual({ change: 'hand-over', person: `p${RAE.discordId}` })
  })

  test('says so when Kith.town stops answering with some handed on already', async () => {
    const w = await changing()
    const other = (await w.call('games.create', { name: 'Hollow' }, GM)) as string
    w.db.sqlite.exec(`
      insert or replace into kith_campaigns (id, kith_campaign_id, link, number, copy)
      select '${other}', kith_campaign_id, link, number, copy from kith_campaigns
      where id = '${w.gameId}'`)
    const real = w.kith.binding.fetch
    let took = false
    w.kith.binding.fetch = async (request: Request) => {
      if (took) return new Response('Bad gateway', { status: 502 })
      const answer = await real(request)
      took = request.url.endsWith('/changes')
      return answer
    }
    await expect(letGo(w, GM, other)).rejects.toThrow(KITH_WORDS.partWay)
  })

  test('lets one go there with nobody to take it', async () => {
    const w = await changing()
    await w.change.remove()
    await letGo(w, GM)
    expect(w.last()?.body).toEqual({ change: 'delete' })
    expect(w.kith.state.copy).toBeNull()
    expect(
      w.db.sqlite.query('select 1 from kith_campaigns where kith_campaign_id is not null').all()
    ).toEqual([])
  })

  test('is not held up by a Campaign Kith.town says they don’t run', async () => {
    const w = await changing()
    w.kith.binding.fetch = async () =>
      Response.json({ error: { code: 'forbidden', message: 'No.' } }, { status: 403 })
    await letGo(w, GM)
    await letGo(w, who('nobody', '777777777777777777'))
  })
})
