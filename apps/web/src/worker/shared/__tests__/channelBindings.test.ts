import { describe, expect, it } from 'bun:test'
import { bindChannel, gameBindingView, soloBindingView, unbindChannel } from '../channelBindings'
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
  await publishGame(db, 'g-2', {
    name: 'Deep Salvage',
    mediatedBy: 'Tam',
    members: [{ discordId: 'tam', mediator: true }]
  })
  return db
}

const bindGame = (gameId: string | null, channelId = 'c-1', channelName?: string) => ({
  channelId,
  gameId,
  channelName
})

describe('channel bindings', () => {
  it('binds a Campaign’s channel for its Mediator, keeping the name without its #', async () => {
    const db = await table()
    expect(await bindChannel(db, 'rosa', bindGame('g-1', 'c-1', '#salvage-run'), 5)).toEqual({
      ok: true,
      binding: {
        channelId: 'c-1',
        channelName: 'salvage-run',
        gameId: 'g-1',
        gameName: 'Reclamation'
      },
      previousChannelId: null
    })
    expect(await gameBindingView(db, 'g-1')).toMatchObject({ channelId: 'c-1' })
  })

  it('refuses a player who is not the Mediator, and a stranger', async () => {
    const db = await table()
    expect(await bindChannel(db, 'tam', bindGame('g-1'))).toMatchObject({ reason: 'forbidden' })
    expect(await bindChannel(db, 'ines', bindGame('g-1'))).toMatchObject({ reason: 'not-found' })
  })

  it('refuses the Organiser who does not mediate, to bind and to unbind (ADR-068 §6)', async () => {
    const db = testDb()
    await publishGame(db, 'g-3', {
      name: 'Long Haul',
      mediatedBy: 'Rosa',
      members: [
        { discordId: 'rosa', mediator: true },
        { discordId: 'odile', mediator: false }
      ]
    })
    expect(await bindChannel(db, 'odile', bindGame('g-3'))).toMatchObject({
      reason: 'forbidden',
      message: 'Only the Campaign’s Mediator can bind a channel to it.'
    })
    await bindChannel(db, 'rosa', bindGame('g-3'))
    expect(await unbindChannel(db, 'odile', 'c-1')).toMatchObject({ reason: 'forbidden' })
    expect(await unbindChannel(db, 'rosa', 'c-1')).toMatchObject({ ok: true })
  })

  it('moves a Campaign to its new channel, naming the old one', async () => {
    const db = await table()
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    expect(await bindChannel(db, 'rosa', bindGame('g-1', 'c-2'))).toMatchObject({
      binding: { channelId: 'c-2' },
      previousChannelId: 'c-1'
    })
    expect(db.sqlite.query('select channel_id from channel_bindings').all()).toEqual([
      { channel_id: 'c-2' }
    ])
  })

  it('binds again idempotently, renaming the channel', async () => {
    const db = await table()
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1', 'old'))
    expect(await bindChannel(db, 'rosa', bindGame('g-1', 'c-1', 'new'))).toMatchObject({
      binding: { channelName: 'new' },
      previousChannelId: null
    })
  })

  it('shares a channel, and its category, with another Campaign', async () => {
    const db = await table()
    const place = { categoryId: 'cat-1', guildId: 'server' }
    await bindChannel(db, 'tam', { ...bindGame('g-2', 'c-1'), ...place })
    expect(await bindChannel(db, 'rosa', { ...bindGame('g-1', 'c-1'), ...place })).toMatchObject({
      ok: true,
      binding: { gameId: 'g-1' }
    })
    expect(await gameBindingView(db, 'g-1')).toMatchObject({ channelId: 'c-1' })
    expect(await gameBindingView(db, 'g-2')).toMatchObject({ channelId: 'c-1' })
    // One that moves on leaves the other be.
    await bindChannel(db, 'rosa', { ...bindGame('g-1', 'c-2'), ...place })
    expect(await gameBindingView(db, 'g-2')).toMatchObject({ channelId: 'c-1' })
  })

  it('unbinds the caller’s Campaign from a shared channel, and asks which of two', async () => {
    const db = await table()
    await bindChannel(db, 'tam', bindGame('g-2', 'c-1'))
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    // A moderator with neither is asked; one unbound there is refused by name.
    expect(await unbindChannel(db, 'ines', 'c-1')).toMatchObject({ reason: 'forbidden' })
    expect(await unbindChannel(db, 'ines', 'c-1', true)).toMatchObject({
      reason: 'not-found',
      message: expect.stringContaining('Deep Salvage, Reclamation')
    })
    expect(await unbindChannel(db, 'rosa', 'c-1', false, 'g-2')).toMatchObject({
      reason: 'not-found'
    })
    expect(await unbindChannel(db, 'rosa', 'c-1', true)).toMatchObject({
      unbound: { gameId: 'g-1' }
    })
    expect(await gameBindingView(db, 'g-2')).toMatchObject({ channelId: 'c-1' })
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    expect(await unbindChannel(db, 'ines', 'c-1', true, 'deep salvage')).toMatchObject({
      unbound: { gameId: 'g-2' }
    })
    expect(await gameBindingView(db, 'g-1')).toMatchObject({ channelId: 'c-1' })
  })

  it('shares no channel with somebody’s solo play', async () => {
    const db = await table()
    await bindChannel(db, 'ines', bindGame(null, 'c-9'))
    expect(await bindChannel(db, 'rosa', bindGame('g-1', 'c-9'))).toMatchObject({
      reason: 'forbidden'
    })
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    expect(await bindChannel(db, 'ines', bindGame(null, 'c-1'))).toMatchObject({
      reason: 'forbidden'
    })
  })

  it('binds one solo channel per account, managed by that account alone', async () => {
    const db = await table()
    await bindChannel(db, 'ines', bindGame(null, 'c-9'))
    expect(await bindChannel(db, 'ines', bindGame(null, 'c-8'))).toMatchObject({
      previousChannelId: 'c-9'
    })
    expect(await soloBindingView(db, 'ines')).toMatchObject({ channelId: 'c-8' })
    expect(await unbindChannel(db, 'rosa', 'c-8')).toMatchObject({ reason: 'forbidden' })
    expect(await unbindChannel(db, 'ines', 'c-8')).toMatchObject({
      ok: true,
      unbound: { channelId: 'c-8' }
    })
    expect(await soloBindingView(db, 'ines')).toBeNull()
  })

  it('a Campaign’s bind never asks Manage Channels; a solo bind in a server does', async () => {
    const db = await table()
    expect(
      await bindChannel(db, 'rosa', { ...bindGame('g-1'), manageChannels: false })
    ).toMatchObject({ ok: true })
    expect(
      await bindChannel(db, 'ines', { ...bindGame(null, 'c-9'), manageChannels: false })
    ).toMatchObject({ reason: 'forbidden', message: expect.stringContaining('Manage Channels') })
    expect(await soloBindingView(db, 'ines')).toBeNull()
    expect(
      await bindChannel(db, 'ines', { ...bindGame(null, 'c-9'), manageChannels: true })
    ).toMatchObject({ ok: true })
  })

  it('Manage Channels does not bind a Campaign', async () => {
    const db = await table()
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    // Tam plays in g-1 and mediates g-2: holding Manage Channels gives no more.
    expect(
      await bindChannel(db, 'tam', { ...bindGame('g-1', 'c-2'), manageChannels: true })
    ).toMatchObject({ reason: 'forbidden' })
    expect(await gameBindingView(db, 'g-1')).toMatchObject({ channelId: 'c-1' })
  })

  it('lets someone with Manage Channels unbind a channel there, and no more', async () => {
    const db = await table()
    await bindChannel(db, 'ines', bindGame(null, 'c-9'))
    await bindChannel(db, 'rosa', bindGame('g-1', 'c-1'))
    expect(await unbindChannel(db, 'tam', 'c-9', false)).toMatchObject({ reason: 'forbidden' })
    expect(await unbindChannel(db, 'tam', 'c-1', false)).toMatchObject({ reason: 'forbidden' })
    expect(await unbindChannel(db, 'tam', 'c-9', true)).toMatchObject({
      unbound: { channelId: 'c-9' }
    })
    expect(await unbindChannel(db, 'tam', 'c-1', true)).toMatchObject({
      unbound: { channelId: 'c-1', gameId: 'g-1' }
    })
  })

  it('unbinds nothing without failing', async () => {
    const db = await table()
    expect(await unbindChannel(db, 'rosa', 'c-404')).toEqual({ ok: true, unbound: null })
  })
})
