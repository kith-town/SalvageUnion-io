/**
 * MD-23: a player whose pilot or mech is unassigned or handed on by the table
 * runner is told, at once, instead of finding the sheet read-only.
 */

import { describe, expect, test } from 'bun:test'
import { assignmentNotices, handedBack } from '../assignmentNotices'

const held = (owner: string | null, name = 'Sparrow', kind: 'pilot' | 'mech' = 'pilot') => ({
  kind,
  id: 'p1',
  name,
  owner
})

describe('what a player is told when an assignment leaves them', () => {
  test('unassigned by somebody else: it says so, and what they can still do', () => {
    expect(assignmentNotices([held('u-me')], [held(null)], 'u-me')).toEqual([
      'Sparrow is no longer assigned to you: whoever runs the table unassigned it. You can still read it.'
    ])
  })

  test('handed to a crewmate', () => {
    expect(assignmentNotices([held('u-me')], [held('u-other')], 'u-me')).toEqual([
      'Sparrow is now assigned to a crewmate. You can still read it.'
    ])
  })

  test('nothing for what was never theirs, what is still theirs, or what left the Campaign', () => {
    expect(assignmentNotices([held('u-other')], [held(null)], 'u-me')).toEqual([])
    expect(assignmentNotices([held('u-me')], [held('u-me')], 'u-me')).toEqual([])
    expect(assignmentNotices([held('u-me')], [], 'u-me')).toEqual([])
    expect(assignmentNotices([held('u-me')], [held(null)], null)).toEqual([])
  })

  test('nothing when the same holder goes by their account id now, whichever name the page knows', () => {
    const [before, now] = [[held('111111111111111111')], [held('a-me')]]
    expect(assignmentNotices(before, now, 'a-me')).toEqual([])
    expect(assignmentNotices(before, now, '111111111111111111')).toEqual([])
    expect(assignmentNotices(before, [held(null)], '111111111111111111')).toHaveLength(1)
  })

  test('nothing for one they handed back themselves', () => {
    handedBack('p1')
    expect(assignmentNotices([held('u-me')], [held(null)], 'u-me')).toEqual([])
    // Once: the next time it is taken from them, they are told.
    expect(assignmentNotices([held('u-me')], [held(null)], 'u-me')).toHaveLength(1)
  })

  test('a hand-back the room refused is not remembered', () => {
    handedBack('p1')()
    expect(assignmentNotices([held('u-me')], [held(null)], 'u-me')).toHaveLength(1)
  })

  test('assigned to them by whoever runs the table: they are told; one they took themselves is not news (r3 A4)', () => {
    expect(assignmentNotices([held(null)], [held('u-me')], 'u-me')).toEqual([
      'Sparrow is now assigned to you.'
    ])
    expect(assignmentNotices([held('u-other')], [held('u-me')], 'u-me')).toHaveLength(1)
    // One that was not in the Game before is theirs by bringing it, not by assignment.
    expect(assignmentNotices([], [held('u-me')], 'u-me')).toEqual([])
    handedBack('p1')
    expect(assignmentNotices([held(null)], [held('u-me')], 'u-me')).toEqual([])
  })

  test('a mech that follows a pilot they took or handed back themselves is not news either (r5 B14)', () => {
    const unit = (kind: 'pilot' | 'mech', id: string, name: string, owner: string | null) => ({
      kind,
      id,
      name,
      owner
    })
    const free = [unit('pilot', 'razor', 'Razor', null), unit('mech', 'thresher', 'Thresher', null)]
    const mine = [
      unit('pilot', 'razor', 'Razor', 'u-me'),
      unit('mech', 'thresher', 'Thresher', 'u-me')
    ]
    handedBack('razor')
    expect(assignmentNotices(free, mine, 'u-me')).toEqual([])
    handedBack('razor')
    expect(assignmentNotices(mine, free, 'u-me')).toEqual([])
    // Assigned by whoever runs the table, both are told.
    expect(assignmentNotices(free, mine, 'u-me')).toHaveLength(2)
  })
})
