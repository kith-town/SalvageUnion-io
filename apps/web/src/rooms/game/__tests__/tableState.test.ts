import { describe, expect, test } from 'bun:test'
import { runAct } from '../acts'
import { AT, bodies, CREATOR, MEDIATOR, op, PLAYER, profile, STRANGER, table } from './harness'

/** A table with a primary crawler and the player's pilot. */
function crewed() {
  const made = table()
  const { room } = made
  room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  return made
}

describe('the Scene', () => {
  test('the Mediator sets its conditions in catalogue order, and the hours pass under them', () => {
    const { room } = table()
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: [], hours: 0 })
    expect(room.scene.passHour(MEDIATOR, AT)).toBe(0)
    room.scene.setConditions(MEDIATOR, ['freezing', 'radiation-storm', 'freezing', 'nope'], AT)
    expect(room.scene.scene(PLAYER)).toEqual({
      conditions: ['radiation-storm', 'freezing'],
      hours: 0
    })
    expect(room.scene.passHour(MEDIATOR, AT)).toBe(1)
    expect(room.scene.passHour(MEDIATOR, AT)).toBe(2)
    room.scene.setConditions(MEDIATOR, ['freezing'], AT)
    expect(room.scene.scene(PLAYER).hours).toBe(2)
    room.scene.setConditions(MEDIATOR, [], AT)
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: [], hours: 0 })
    expect(room.scene.scene(STRANGER)).toEqual({ conditions: [], hours: 0 })
    expect(() => room.scene.setConditions(PLAYER, ['freezing'], AT)).toThrow()
    expect(() => room.scene.passHour(PLAYER, AT)).toThrow()
  })
})

describe('up now', () => {
  test('the Mediator marks whose turn it is, every seat reads it, and clearing it reads newer', () => {
    const { room } = table()
    room.scene.setUpNow(MEDIATOR, 'p1', AT)
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: [], hours: 0, upNow: 'p1' })
    expect(room.scene.updatedAt('scene')).toBe(AT)
    room.scene.setConditions(MEDIATOR, ['freezing'], AT + 1)
    expect(room.scene.scene(PLAYER).upNow).toBe('p1')
    room.scene.setUpNow(MEDIATOR, 'p2', AT + 2)
    expect(room.scene.scene(PLAYER).upNow).toBe('p2')
    room.scene.setUpNow(MEDIATOR, null, AT + 3)
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: ['freezing'], hours: 0 })
    expect(room.scene.updatedAt('scene')).toBe(AT + 3)
    expect(room.scene.scene(STRANGER)).toEqual({ conditions: [], hours: 0 })
    expect(() => room.scene.setUpNow(PLAYER, 'p1', AT)).toThrow('Only the Mediator')
    expect(() => room.scene.setUpNow(MEDIATOR, '', AT)).toThrow()
    // A marker is no roll and no alert.
    expect(room.log.rolls(PLAYER)).toEqual([])
    expect(room.log.alerts(PLAYER)).toEqual([])
  })
})

/** ADR-068 §4: what the Mediator puts on the table, filtered as the room keeps it. */
describe('on the table, and Hold', () => {
  test('an NPC is served by its name and kind alone; a roll table by its name; null clears', () => {
    const { room } = table()
    const id = room.opposition.addNpc(
      MEDIATOR,
      { name: 'Raider 2', refSchema: 'npcs', refSlug: 'raider', currentHp: 5, maxHp: 6 },
      AT
    )
    room.scene.putOnTable(MEDIATOR, { kind: 'npc', npcId: id }, AT + 1)
    expect(room.scene.scene(PLAYER).onTable).toEqual({
      kind: 'npc',
      name: 'Raider 2',
      refSchema: 'npcs',
      refSlug: 'raider'
    })
    expect(room.scene.updatedAt('scene')).toBe(AT + 1)
    // Its numbers moving changes nothing a player is served.
    room.opposition.updateNpc(MEDIATOR, id, { currentHp: 1 }, AT + 2)
    expect(JSON.stringify(room.scene.scene(PLAYER))).not.toContain('Hp')
    room.scene.putOnTable(MEDIATOR, { kind: 'table', name: ' Core Mechanic ' }, AT + 3)
    expect(room.scene.scene(PLAYER).onTable).toEqual({ kind: 'table', name: 'Core Mechanic' })
    room.scene.putOnTable(MEDIATOR, null, AT + 4)
    expect(room.scene.scene(PLAYER).onTable).toBeUndefined()
    expect(room.scene.updatedAt('scene')).toBe(AT + 4)
    expect(() => room.scene.putOnTable(PLAYER, { kind: 'table', name: 'X' }, AT)).toThrow(
      'Only the Mediator'
    )
    expect(() => room.scene.putOnTable(MEDIATOR, { kind: 'npc', npcId: 'gone' }, AT)).toThrow(
      'no longer on the tray'
    )
    expect(() => room.scene.putOnTable(MEDIATOR, { kind: 'table', name: ' ' }, AT)).toThrow()
  })

  test('the Mediator holds the table and lets it go; every seat reads it', () => {
    const { room } = table()
    room.scene.setHold(MEDIATOR, true, AT)
    expect(room.scene.scene(PLAYER).hold).toBe(true)
    expect(room.scene.scene(STRANGER).hold).toBeUndefined()
    room.scene.setHold(MEDIATOR, false, AT + 1)
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: [], hours: 0 })
    expect(() => room.scene.setHold(PLAYER, true, AT)).toThrow('Only the Mediator')
    const c = { room, actor: MEDIATOR, gameId: 'g1', at: AT + 2 }
    expect(runAct(c, 'scenes.hold', { hold: true })).toEqual({ ok: true, value: undefined })
  })
})

describe('asking a seat for a roll', () => {
  test('the Mediator asks; only that seat and the Mediator read it; the seat answers it', () => {
    const { room } = crewed()
    room.scene.askRoll(MEDIATOR, 'p1', ' Core Mechanic ', AT + 1)
    const ask = [{ pilotId: 'p1', table: 'Core Mechanic' }]
    expect(room.scene.scene(MEDIATOR).asks).toEqual(ask)
    expect(room.scene.scene(PLAYER).asks).toEqual(ask)
    expect(room.scene.scene(CREATOR).asks).toBeUndefined()
    expect(room.scene.updatedAt('scene')).toBe(AT + 1)
    expect(() => room.scene.askRoll(PLAYER, 'p1', 'Core Mechanic', AT)).toThrow('Only the Mediator')
    expect(() => room.scene.askRoll(MEDIATOR, 'c1', 'Core Mechanic', AT)).toThrow('not a Pilot')
    expect(() => room.scene.answerAsk(CREATOR, 'p1', AT)).toThrow()
    room.scene.answerAsk(PLAYER, 'p1', AT + 2)
    expect(room.scene.scene(MEDIATOR).asks).toBeUndefined()
    room.scene.askRoll(MEDIATOR, 'p1', 'Group Initiative', AT + 3)
    room.scene.askRoll(MEDIATOR, 'p1', null, AT + 4)
    expect(room.scene.scene(PLAYER)).toEqual({ conditions: [], hours: 0 })
    const c = { room, actor: MEDIATOR, gameId: 'g1', at: AT + 5 }
    expect(runAct(c, 'scenes.askRoll', { pilotId: 'p1', table: 'Core Mechanic' }).ok).toBe(true)
    expect(runAct({ ...c, actor: PLAYER }, 'scenes.answerAsk', { pilotId: 'p1' }).ok).toBe(true)
  })
})

describe("the Mediator's rolls", () => {
  const roll = (description: string, hidden: boolean, ts: number) => ({
    entityType: 'game',
    field: 'roll',
    after: { description, ...(hidden ? { private: true } : {}) },
    source: 'play',
    ts
  })

  test('a shared one reaches every seat; a private one only the Mediator', () => {
    const { room } = table()
    room.log.append(MEDIATOR, [roll('Mediator · Morale · 4', false, AT)])
    room.log.append(MEDIATOR, [roll('Mediator · Reaction · 9', true, AT + 1)])
    expect(room.log.rolls(PLAYER).map(r => r.description)).toEqual(['Mediator · Morale · 4'])
    expect(room.log.rolls(MEDIATOR)).toMatchObject([
      { description: 'Mediator · Reaction · 9', private: true },
      { description: 'Mediator · Morale · 4' }
    ])
    expect(room.log.rolls(MEDIATOR)[1]).not.toHaveProperty('private')
  })

  test("a player's roll is never private, whatever the client sent", () => {
    const { room } = table()
    room.log.append(PLAYER, [roll('Rook · Core Mechanic · 14', true, AT)])
    expect(room.log.rolls(CREATOR)).toMatchObject([{ description: 'Rook · Core Mechanic · 14' }])
    expect(room.log.rolls(PLAYER)[0]).not.toHaveProperty('private')
  })
})

describe('the area being salvaged', () => {
  test('each roll spends 1 Supply, on the Tech Level it was set at, until it is picked clean', () => {
    const { room } = crewed()
    expect(() => room.scene.spendSupply(PLAYER, 'p1', AT)).toThrow('no area to salvage')
    room.scene.setSalvageArea(MEDIATOR, { name: '  Raider Camp ', techLevel: 3, supply: 2 }, AT)
    expect(room.scene.salvageArea(PLAYER)).toEqual({ name: 'Raider Camp', techLevel: 3, supply: 2 })
    expect(room.scene.salvageArea(STRANGER)).toBeNull()
    expect(room.scene.spendSupply(PLAYER, 'p1', AT)).toEqual({ techLevel: 3, supply: 1 })
    expect(room.scene.spendSupply(PLAYER, 'p1', AT)).toEqual({ techLevel: 3, supply: 0 })
    expect(() => room.scene.spendSupply(PLAYER, 'p1', AT)).toThrow('picked clean')
    // Only whoever plays the pilot rolls for it, and only a pilot rolls.
    expect(() => room.scene.spendSupply(MEDIATOR, 'p1', AT)).toThrow()
    expect(() => room.scene.spendSupply(MEDIATOR, 'c1', AT)).toThrow('not in this Campaign')
    expect(() =>
      room.scene.setSalvageArea(MEDIATOR, { name: 'x', techLevel: 9, supply: 1 }, AT)
    ).toThrow('Tech Level of 1 to 6')
    expect(() =>
      room.scene.setSalvageArea(PLAYER, { name: 'x', techLevel: 1, supply: 1 }, AT)
    ).toThrow()
    room.scene.setSalvageArea(MEDIATOR, null, AT)
    expect(room.scene.salvageArea(PLAYER)).toBeNull()
  })
})

describe('the retired ledger', () => {
  test('its pay-out source stays one no client may send', () => {
    const { room } = crewed()
    expect(() =>
      room.units.submit(MEDIATOR, [op('c1', { scrapPool: { tl1: 99 } }, { source: 'ledger' })])
    ).toThrow('only come from the Campaign')
  })
})

describe('Safety Protocols', () => {
  test('a post that did not land is told to its shower and the table runner alone', () => {
    const { room } = table()
    room.roster.redeem(STRANGER, room.roster.inviteCode(MEDIATOR, AT), profile('Third'), AT)
    room.safety.showStop(PLAYER, 's1', AT)
    expect(room.safety.heardInDiscord(AT, false, AT + 1)).toBe(true)
    expect(room.safety.heardInDiscord(AT, false, AT + 2)).toBe(false)
    expect(room.safety.stopSign(PLAYER)?.stop?.missed).toBe(true)
    expect(room.safety.stopSign(MEDIATOR)?.stop?.missed).toBe(true)
    expect(room.safety.stopSign(STRANGER)?.stop).toEqual({ shownAt: AT, mine: false })
    // Landed on the second try.
    expect(room.safety.heardInDiscord(AT, true, AT + 3)).toBe(true)
    expect(room.safety.stopSign(PLAYER)?.stop).toEqual({ shownAt: AT, mine: true })
    // Word of an earlier sign says nothing of the one that is up.
    room.safety.liftStop(PLAYER, AT + 5)
    expect(room.safety.showStop(PLAYER, 's2', AT + 6)).toEqual({ id: 's2', wentUp: true })
    expect(room.safety.heardInDiscord(AT, false, AT + 7)).toBe(false)
  })

  test('the Stop Sign pauses the game without saying who, and is lifted by them or the table runner', () => {
    const { room } = table()
    expect(room.safety.stopSign(STRANGER)).toBeNull()
    expect(room.safety.showStop(PLAYER, 's1', AT)).toEqual({ id: 's1', wentUp: true })
    // Theirs already.
    expect(room.safety.showStop(PLAYER, 's2', AT + 5)).toBeNull()
    expect(room.safety.stopSign(PLAYER)).toEqual({
      stop: { shownAt: AT, mine: true },
      mayLift: true
    })
    expect(room.safety.stopSign(CREATOR)).toEqual({
      stop: { shownAt: AT, mine: false },
      mayLift: false
    })
    const by = String(room.store.member(PLAYER)?.displayName)
    expect(room.safety.stopSign(MEDIATOR)).toEqual({
      stop: { shownAt: AT, mine: false, by },
      mayLift: true
    })
    expect(() => room.safety.liftStop(CREATOR, AT)).toThrow('Only whoever showed')
    room.safety.liftStop(MEDIATOR, AT)
    expect(room.safety.stopSign(PLAYER)?.stop).toBeNull()
    room.safety.liftStop(PLAYER, AT)
  })

  test('shown by two, it is the table runner’s to lift, and forgets whoever leaves', () => {
    const { room } = table()
    room.safety.showStop(PLAYER, 's1', AT)
    expect(room.safety.showStop(CREATOR, 's2', AT + 1)).toEqual({ id: 's2', wentUp: false })
    expect(room.safety.stopSign(PLAYER)?.mayLift).toBe(false)
    room.forget(PLAYER, AT + 2)
    expect(JSON.stringify(room.store.rows('select * from stop_sign'))).not.toContain(PLAYER)
    expect(room.safety.shownAt()).toBe(AT)
    // Named by when it was shown, only that one: a newer one stays up.
    expect(room.safety.liftStop(MEDIATOR, AT + 3, AT - 1)).toEqual([])
    expect(room.safety.shownAt()).toBe(AT)
    expect(room.safety.liftStop(MEDIATOR, AT + 3, AT)).toEqual(['s1', 's2'])
  })

  test('shown or lifted on Kith.town, it is here too, and what was lifted here stays lifted', () => {
    const { room } = table()
    const up = [{ id: 'k1', name: 'Rook', account: PLAYER, gm: MEDIATOR }]
    expect(room.safety.hearKith({ rev: 1, up }, AT)).toEqual({ lifted: [], now: 'up' })
    expect(room.safety.isToldByKith()).toBe(true)
    expect(room.safety.stopSign(MEDIATOR)?.stop?.by).toBe('Rook')
    expect(room.safety.stopSign(CREATOR)?.stop).toEqual({ shownAt: AT, mine: false })
    expect(room.safety.hearKith({ rev: 2, up: [] }, AT + 1)).toEqual({ lifted: [], now: 'down' })
    room.safety.showStop(PLAYER, 's1', AT + 2)
    room.safety.takenByKith('s1', 'k2')
    room.safety.liftStop(PLAYER, AT + 3)
    const told = { rev: 3, up: [{ id: 'k2', name: 'Rook', account: PLAYER, gm: MEDIATOR }] }
    expect(room.safety.hearKith(told, AT + 4)).toEqual({ lifted: ['k2'], now: null })
  })

  test('a sign shown before the room kept who the Mediator was is still up, and lifts', () => {
    const { room } = table()
    room.store.rows(
      'insert into stop_sign (id, shown_by, shown_at, updated_at) values (1, ?, ?, ?)',
      PLAYER,
      AT,
      AT
    )
    expect(room.safety.stopSign(PLAYER)?.stop).toEqual({ shownAt: AT, mine: true })
    expect(room.safety.stopSign(MEDIATOR)?.stop?.by).toBeTruthy()
    expect(room.safety.liftStop(PLAYER, AT + 1)).toHaveLength(1)
    expect(room.safety.shownAt()).toBeNull()
  })

  test('a Worker rolled back to one that keeps no presses has its word on the sign kept', () => {
    const { room } = table()
    room.safety.showStop(PLAYER, 's1', AT)
    room.store.rows('update stop_sign set shown_by = null, shown_at = null')
    expect(room.safety.shownAt()).toBeNull()
    room.store.rows('update stop_sign set shown_by = ?, shown_at = ?', CREATOR, AT + 5)
    expect(room.safety.stopSign(CREATOR)?.stop).toEqual({ shownAt: AT + 5, mine: true })
    expect(room.safety.liftStop(CREATOR, AT + 6)).toEqual([`before-${AT + 5}`])
    expect(room.safety.shownAt()).toBeNull()
  })

  test('each showing is posted, however soon after another', () => {
    const { room } = table()
    room.safety.showStop(PLAYER, 's1', AT)
    expect(room.safety.shownAt()).toBe(AT)
    room.safety.liftStop(PLAYER, AT + 1)
    expect(room.safety.shownAt()).toBeNull()
    expect(room.safety.showStop(PLAYER, 's2', AT + 2)?.wentUp).toBe(true)
  })
})

describe('the table’s acts, by their Convex names', () => {
  test('each reaches its part of the room, and a refusal is an answer', () => {
    const { room } = crewed()
    const as = (actor: string) => ({ room, actor, gameId: 'g1', at: AT })
    const med = as(MEDIATOR)
    const me = as(PLAYER)
    runAct(med, 'scenes.setConditions', { conditions: ['freezing'] })
    expect(runAct(med, 'scenes.passHour', undefined as never)).toEqual({ ok: true, value: 1 })
    expect(runAct(me, 'scenes.current', undefined as never)).toMatchObject({ value: { hours: 1 } })
    runAct(med, 'salvageAreas.set', { area: { name: '', techLevel: 2, supply: 1 } })
    expect(runAct(me, 'salvageAreas.spend', { pilotId: 'p1' })).toEqual({
      ok: true,
      value: { techLevel: 2, supply: 0 }
    })
    expect(runAct(me, 'salvageAreas.spend', { pilotId: 'p1' })).toEqual({
      ok: false,
      refusal: 'This area is picked clean'
    })
    expect(runAct(me, 'salvageAreas.here', undefined as never)).toMatchObject({
      value: { supply: 0 }
    })

    expect(runAct(me, 'safety.showStop', undefined as never)).toMatchObject({
      ok: true,
      value: { wentUp: true }
    })
    expect(runAct(me, 'safety.stopSign', undefined as never)).toMatchObject({
      value: { stop: { mine: true }, mayLift: true }
    })
    runAct(me, 'safety.liftStop', undefined as never)
  })
})
