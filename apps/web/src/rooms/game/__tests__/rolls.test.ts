import { describe, expect, test } from 'bun:test'
import { rollsPage } from '../rolls'
import { AT, MEDIATOR, PLAYER, STRANGER, table } from './harness'

/** The Rolls list (play.md §3): every shape a roll was ever kept in, read as one. */

const roll = (after: object, ts: number, source = 'sheet') => ({
  entityType: 'game',
  field: 'roll',
  after,
  source,
  ts
})

describe('a Campaign’s rolls', () => {
  test('a sheet’s names the pilot, what was rolled, the dice and where they landed', () => {
    const { room } = table()
    const kept = {
      description: 'Ash · Reload · 17 · It works',
      result: { kind: 'core', roll: 17, outcome: 'It works' },
      what: 'Reload',
      rolls: [17]
    }
    room.log.append(PLAYER, [roll({ ...kept, character: 'Ash' }, AT + 1)])
    room.log.append(MEDIATOR, [roll({ ...kept, character: 'Ash', byGm: true }, AT + 2)])
    const { rolls, more } = rollsPage(room.store, PLAYER)
    expect(more).toBe(false)
    const said = { character: 'Ash', what: 'Reload', dice: '17', outcome: 'It works' }
    expect(rolls).toEqual([
      { id: expect.any(String), at: AT + 2, who: 'Med', ...said, byGm: true },
      { id: expect.any(String), at: AT + 1, who: 'Player', ...said }
    ])
  })

  test('the bot’s and Play’s lines are read for their parts', () => {
    const { room } = table()
    room.log.append(PLAYER, [
      roll({ description: 'Player · Core Mechanic · 14 · Good · Enough' }, AT + 1, 'discord'),
      roll({ description: 'Ash · Reload · Rifle 2 · 9' }, AT + 2, 'play'),
      roll({ description: 'Ash · A note' }, AT + 3, 'play')
    ])
    expect(
      rollsPage(room.store, PLAYER).rolls.map(({ id: _id, at: _at, who: _who, ...said }) => said)
    ).toEqual([
      { character: 'Ash', what: 'A note', dice: '', outcome: '' },
      { character: 'Ash', what: 'Reload · Rifle 2', dice: '9', outcome: '' },
      { what: 'Core Mechanic', dice: '14', outcome: 'Good · Enough' }
    ])
  })

  test('a private roll is the Mediator’s alone until it is revealed, a veiled one keeps its names, and a stranger reads none', () => {
    const { room } = table()
    const after = { description: 'Mediator · Warlord · Rifle · 3 · Failure' }
    room.log.append(MEDIATOR, [
      roll({ ...after, private: true }, AT + 1, 'play'),
      roll({ ...after, private: true, revealed: true }, AT + 2, 'play'),
      roll({ ...after, veiled: 'Mediator rolled · 3 · Failure' }, AT + 3, 'play')
    ])
    const read = (who: string) => rollsPage(room.store, who).rolls
    expect(read(MEDIATOR).map(({ what, private: hidden }) => [what, hidden])).toEqual([
      ['Warlord · Rifle', undefined],
      ['Warlord · Rifle', undefined],
      ['Warlord · Rifle', true]
    ])
    expect(read(PLAYER).map(({ what, dice, outcome }) => [what, dice, outcome])).toEqual([
      ['', '3', 'Failure'],
      ['Warlord · Rifle', '3', 'Failure']
    ])
    expect(read(STRANGER)).toEqual([])
  })

  test('pages go back to the first roll, each roll once, also where many share a time', () => {
    const { room } = table()
    const rolls = Array.from({ length: 70 }, (_, i) =>
      roll({ what: `r${i}`, rolls: [1] }, AT + Math.floor(i / 50))
    )
    room.log.append(PLAYER, rolls)
    const seen: string[] = []
    let page = rollsPage(room.store, PLAYER)
    for (;;) {
      seen.push(...page.rolls.map(one => one.what))
      const last = page.rolls.at(-1)
      if (!page.more || last === undefined) break
      page = rollsPage(room.store, PLAYER, { at: last.at, id: last.id })
    }
    expect(seen).toHaveLength(70)
    expect(new Set(seen).size).toBe(70)
  })
})
