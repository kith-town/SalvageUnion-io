import { describe, expect, test } from 'bun:test'
import { accountSocketPath } from '../../routes'
import { unitName } from '../units'
import { AT, bodies, CREATOR, MEDIATOR, PLAYER, table } from './harness'

/** The room's refusals a player can reach, each in the words they read. */

function crewed() {
  const made = table()
  const { room } = made
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  room.units.create(PLAYER, { id: 'p2', kind: 'pilot', body: bodies.pilot('p2'), at: AT })
  room.units.create(PLAYER, { id: 'm1', kind: 'mech', body: bodies.mech('m1'), at: AT })
  room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
  return made
}

describe('what the room refuses', () => {
  test('a sheet with no name is called nothing', () => {
    expect(unitName({ kind: 'pilot', body: { callsign: ' ', name: '' } })).toBeNull()
    expect(unitName({ kind: 'mech', body: { name: ' Rig ' } })).toBe('Rig')
  })

  test('holding, unassigning and the primary crawler answer to their roles', () => {
    const { room } = crewed()
    expect(() => room.units.unassign(CREATOR, 'p1', AT)).toThrow('Only its holder')
    expect(() => room.units.setPrimaryCrawler(MEDIATOR, 'p1')).toThrow('not in this Campaign')
  })

  test('a player takes a free sheet for themselves, and only that', () => {
    const { room } = crewed()
    room.units.create(MEDIATOR, { id: 'p3', kind: 'pilot', body: bodies.pilot('p3'), at: AT })
    expect(() => room.units.assign(PLAYER, 'p3', AT)).toThrow('A crewmate already holds that')
    expect(() => room.units.assign(PLAYER, 'p1', AT, MEDIATOR)).toThrow('Only the Mediator')
  })

  test('a link whose ends do not fit its type is a defect', () => {
    const { room } = crewed()
    expect(() =>
      room.units.drawLink(PLAYER, {
        type: 'mech-to-pilot',
        from: { type: 'pilot', id: 'p1' },
        to: { type: 'mech', id: 'm1' }
      })
    ).toThrow('cannot join')
    expect(() =>
      room.units.drawLink(MEDIATOR, {
        type: 'npc-to-crawler',
        from: { type: 'npc', id: 'n1' },
        to: { type: 'crawler', id: 'c1' }
      })
    ).toThrow('crew slot')
  })

  test('the account socket has its path', () => {
    expect(accountSocketPath()).toMatch(/\/account\/socket$/)
  })
})
