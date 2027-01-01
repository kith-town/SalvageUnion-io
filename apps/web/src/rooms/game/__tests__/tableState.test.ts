import { describe, expect, test } from 'bun:test'
import { AT, bodies, CREATOR, MEDIATOR, op, PLAYER, profile, STRANGER, table } from './harness'

/** A table with a primary crawler and the player's pilot. */
function crewed() {
  const made = table()
  const { room } = made
  room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  return made
}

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
    const up = [{ id: 'k1', name: 'Rook', accounts: [PLAYER], gms: [MEDIATOR] }]
    expect(room.safety.hearKith({ rev: 1, up }, AT)).toEqual({ lifted: [], now: 'up' })
    expect(room.safety.isToldByKith()).toBe(true)
    expect(room.safety.stopSign(MEDIATOR)?.stop?.by).toBe('Rook')
    expect(room.safety.stopSign(CREATOR)?.stop).toEqual({ shownAt: AT, mine: false })
    expect(room.safety.hearKith({ rev: 2, up: [] }, AT + 1)).toEqual({ lifted: [], now: 'down' })
    room.safety.showStop(PLAYER, 's1', AT + 2)
    room.safety.takenByKith('s1', 'k2')
    room.safety.liftStop(PLAYER, AT + 3)
    const told = { rev: 3, up: [{ id: 'k2', name: 'Rook', accounts: [PLAYER], gms: [MEDIATOR] }] }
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
