import { describe, expect, test } from 'bun:test'
import type { Caller } from '../gameCalls'
import { invitePreview } from '../games'
import { comeIn, heldCopy, settle, takeCopy, unlink } from '../kithCopy'
import { link } from '../kithLink'
import { checkCopies } from '../kithNight'
import { CHANNEL, GM, KIT, LOCAL, linked, person, RAE, who, world } from './kithed'

/** This site's copy of a campaign Kith.town keeps (kith.md §11): made-up people throughout. */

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

  test('has pilots said again for whoever it gives a seat, here already or not', async () => {
    const { deps, game, send, gameId } = await linked()
    const room = game(gameId)
    const said: string[] = []
    room.tellKith = async one => said.push(one) > 0
    room.tellKithAll = async () => void said.push('all')
    await send({ players: [rae] })
    expect(said).toEqual([RAE.person])
    // Kit plays here, and the copy held doesn't have them: only now do they get a seat there.
    await send({ players: [rae, kit] })
    await deps.db
      .prepare("update kith_copies set copy = json_remove(copy, '$.players[1]') where game_id = ?1")
      .bind(gameId)
      .run()
    said.length = 0
    await send({ players: [rae, kit] })
    expect(said).toEqual([KIT.person])
    await send({ name: 'Iron Coast' })
    expect(said).toEqual([KIT.person])
    // Cut off before anybody was told, and then a newer one comes.
    await deps.db
      .prepare("update kith_copies set copy = json_remove(copy, '$.players[1]') where game_id = ?1")
      .bind(gameId)
      .run()
    const { keep } = room
    room.keep = async () => {
      throw new Error('room down')
    }
    await expect(send()).rejects.toThrow('room down')
    room.keep = keep
    said.length = 0
    await send()
    expect(said).toEqual([KIT.person])
    // The first copy held: linking may have seated anybody.
    await deps.db.prepare('delete from kith_copies where game_id = ?1').bind(gameId).run()
    await send()
    expect(said).toEqual([KIT.person, 'all'])
  })

  test('changes nothing when it is an older one, or comes twice', async () => {
    const { deps, send, here, kith, copy, gameId } = await linked()
    const newer = await send({ name: 'Iron Coast', players: [rae] })
    const now = await here(gameId)
    expect(await takeCopy(deps, { ...copy, name: 'Old', players: [kit] })).toEqual(newer)
    expect(await takeCopy(deps, kith.state.copy)).toEqual(newer)
    expect(await here(gameId)).toEqual(now)
  })

  test('is written again when it was cut short, until all of it is', async () => {
    const { deps, game, send, here, kith, gameId } = await linked()
    const room = game(gameId)
    const { keep } = room
    room.keep = async () => {
      throw new Error('room down')
    }
    await expect(send({ name: 'Iron Coast', players: [rae] })).rejects.toThrow('room down')
    const cut = await heldCopy(deps.db, gameId)
    expect(cut?.settled).toBeLessThan(cut?.number ?? 0)
    room.keep = keep
    expect(await takeCopy(deps, kith.state.copy)).toEqual({ number: 2 })
    expect(await here(gameId)).toMatchObject({
      name: 'Iron Coast',
      room: { players: [RAE.person] }
    })
    expect((await settle(deps, gameId))?.changed).toEqual([])
  })

  test('gives one place to somebody with two accounts here', async () => {
    const { db, send, here, signUp, gameId } = await linked()
    signUp(who('rae2', '444444444444444444'))
    db.sqlite.exec("update accounts set central_id = 'kith:k9' where account_id = 'acct-rae2'")
    await send({ players: [person(RAE.discordId, { accountId: 'k9' })] })
    expect((await here(gameId))?.players).toHaveLength(1)
  })

  test('lists somebody with no account here by name, and has them in once they sign in', async () => {
    const { deps, ask, send, here, signUp, gameId } = await linked([rae])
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
    await comeIn(deps, LEE)
    expect((await here(gameId))?.players).toEqual([LEE.person, RAE.person])
  })

  test('has somebody new in their other Campaigns though one can’t be settled', async () => {
    const { signUp, call, deps, copy, gameId, db, game } = await linked()
    const NEW = who('new', '444444444444444444')
    const other = (await call('games.create', { name: 'Hollow' }, KIT)) as string
    const players = [person(NEW.discordId)]
    const more = { ...copy, number: copy.number + 9, players }
    await takeCopy(deps, more)
    db.sqlite.query('delete from kith_links where game_id = ?').run(other)
    const gm = person(KIT.discordId)
    const theirs = { link: 'link-2', campaignId: 'other', siteCampaignId: other, gm }
    await takeCopy(deps, { ...more, ...theirs })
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
    const { deps, copy, call, gameId } = await linked()
    expect(await takeCopy(deps, { ...copy, siteCampaignId: 'nope', number: 9 })).toEqual({
      gone: true
    })
    // Linked to one campaign on Kith.town, another never changes it.
    expect(await takeCopy(deps, { ...copy, campaignId: 'c2', number: 9, name: 'Theirs' })).toEqual({
      gone: true
    })
    expect((await heldCopy(deps.db, gameId))?.copy.name).toBe('Marlowe')
    await call('games.destroy', { gameId }, GM)
    expect(await takeCopy(deps, { ...copy, number: 9 })).toEqual({ gone: true })
    await expect(takeCopy(deps, { ...copy, name: 4 })).rejects.toThrow('not a copy')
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
    const { deps, copy, gameId } = await linked()
    await unlink(deps, gameId)
    expect(await takeCopy(deps, { ...copy, number: 9 })).toEqual({ gone: true })
    // Linked again, by another link, it is.
    expect(await takeCopy(deps, { ...copy, link: 'another', number: 10 })).toEqual({ number: 10 })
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
      siteCampaignId: gameId,
      name: 'Marlowe',
      url: `https://salvageunion.io/campaigns/${gameId}`,
      takes: null,
      players: [{ person: RAE.discordId, name: 'rae' }]
    }
    expect(await link(w.siteDeps, { ...ask, siteCampaignId: gameId })).toEqual(known)
    // Named or not, it is the same one from then on.
    expect(await link(w.siteDeps, ask)).toEqual(known)
  })

  test('makes one for a campaign that is new here', async () => {
    const { siteDeps, here } = world()
    const made = await link(siteDeps, ask)
    expect(made).toMatchObject({ name: 'Dusk', takes: null, players: [] })
    expect(await here(made.siteCampaignId)).toMatchObject({ gm: GM.person, name: 'Dusk' })
    await expect(link(siteDeps, { ...ask, name: '' })).rejects.toThrow()
  })
})

describe('the nightly check', () => {
  test('finds nothing when all is as Kith.town has it, or it is away', async () => {
    const { deps, kith, send } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    expect(await checkCopies(deps)).toBe(0)
    kith.state.up = false
    expect(await checkCopies(deps)).toBe(0)
  })

  test('puts right what differs, and counts it', async () => {
    const { deps, game, kith, send, here, copy, gameId } = await linked()
    await send({ name: 'Iron Coast', players: [rae] })
    await game(gameId).dismiss(RAE.person, RAE.person)
    expect(await checkCopies(deps)).toBe(1)
    expect((await here(gameId))?.players).toEqual([RAE.person])
    // One that never got here.
    kith.state.copy = { ...copy, number: 8, name: 'Dusk', players: [rae] }
    expect(await checkCopies(deps)).toBe(1)
    expect((await here(gameId))?.name).toBe('Dusk')
    // Linked no more, it is this site's own.
    kith.state.copy = null
    expect(await checkCopies(deps)).toBe(1)
    expect(await deps.db.prepare('select 1 from kith_links').first()).toBeNull()
    expect(await checkCopies(deps)).toBe(0)
  })
})
