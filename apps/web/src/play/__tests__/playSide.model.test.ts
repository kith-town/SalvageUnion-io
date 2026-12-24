/** Finding a roll table, a Campaign's channel line, and how the table's events read ("Last session"). */

import { describe, expect, test } from 'bun:test'
import type { TableEvent } from '../../rooms/game/events'
import { postsToLabel } from '../channels.model'
import { tableLine } from '../feed.model'
import { findTables } from '../tables.model'

describe('the Tables (table.md §12)', () => {
  test('Find: names holding the query, those starting with it first, at most six', () => {
    const names = ['Reactor Overload', 'Core Mechanic', 'Rumour', 'Rumour Table', 'Critical Damage']
    expect(findTables(names, 'rum')).toEqual(['Rumour', 'Rumour Table'])
    expect(findTables(names, 'o')).toHaveLength(4)
    expect(findTables(names, '  ')).toEqual([])
  })
})

describe('Discord channels (play.md §7)', () => {
  test('a Campaign’s settings say where its dice rolls post: the channel by name, else its own', () => {
    const named = { channelId: 'c1', channelName: 'salvage-run', boundAt: 1 }
    expect(postsToLabel(named)).toBe('Dice rolls post to #salvage-run')
    expect(postsToLabel({ ...named, channelName: null })).toBe(
      'Dice rolls post to the Campaign’s channel'
    )
  })
})

// MD2-12: one Feed called the Mediator 'You', 'Mediator' and 'Crewmate'.
describe('the Mediator on the Feed', () => {
  const event = (
    kind: 'alert' | 'proposal' | 'session' | 'join' | 'downtime' | 'role' | 'stop' | 'leave',
    text: string,
    actorId: string,
    over: Partial<TableEvent> = {}
  ): TableEvent => ({ _id: text, ts: 1, kind, text, actorId, ...over })

  test('Downtime, the role and my own answer are named like every other line (r3 A6)', () => {
    const events = [
      event('downtime', 'Mediator began Downtime', 'med'),
      event('downtime', 'Mediator ended Downtime', 'med'),
      event('role', 'Crewmate now mediates this Campaign', 'org', { about: 'med' }),
      event('proposal', 'Crewmate accepted: Bonesaw HP → 5', 'nell', { answer: 'accepted' }),
      event('proposal', 'Crewmate undid: Bonesaw HP → 5', 'nell', { answer: 'undone' }),
      event('join', 'Crewmate joined the Campaign', 'nell')
    ]
    expect(events.map(e => tableLine(e, 'med'))).toEqual([
      'You began Downtime',
      'You ended Downtime',
      'You now mediate this Campaign',
      'Crewmate accepted: Bonesaw HP → 5',
      'Crewmate undid: Bonesaw HP → 5',
      'Crewmate joined the Campaign'
    ])
    expect(events.map(e => tableLine(e, 'nell'))).toEqual([
      'Mediator began Downtime',
      'Mediator ended Downtime',
      'Crewmate now mediates this Campaign',
      'You accepted: Bonesaw HP → 5',
      'You undid: Bonesaw HP → 5',
      'You joined the Campaign'
    ])
    // A Mediator's roll on a list that knows no roller's name ("Last session").
    const rolled = {
      _id: 'r',
      ts: 1,
      kind: 'roll' as const,
      text: 'Mediator · Morale · 4',
      actorId: 'med'
    }
    expect(tableLine(rolled, 'med')).toBe('You · Morale · 4')
    expect(tableLine(rolled, 'nell')).toBe('Mediator · Morale · 4')
  })

  test('the Stop Sign lifted and a removal read You on your own screen (r6 A9)', () => {
    const lifted = event('stop', 'Nell lifted the Stop Sign. Play resumes.', 'nell')
    expect(tableLine(lifted, 'nell')).toBe('You lifted the Stop Sign. Play resumes.')
    expect(tableLine(lifted, 'med')).toBe('Nell lifted the Stop Sign. Play resumes.')
    const removed = event('leave', 'Nell was removed from the Campaign', 'org', { about: 'nell' })
    expect(tableLine(removed, 'nell')).toBe('You were removed from the Campaign')
    expect(tableLine(removed, 'med')).toBe('Nell was removed from the Campaign')
  })
})
