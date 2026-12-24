import { beforeEach, describe, expect, test } from 'bun:test'
import type { TableEvent } from '../../rooms/game/events'
import type { StackedNotice } from '../tableNotices.model'
import {
  gameOfPage,
  gamesGone,
  leavingOnPurpose,
  lostRole,
  onGamePages,
  pausedTitle,
  pinnedRole,
  resetOwnActsForTests,
  resumedTitle,
  shownNotices,
  standingDownOnPurpose
} from '../tableNotices.model'

// Every test starts with no leave or stand-down marked as the viewer's own.
beforeEach(resetOwnActsForTests)

const event = (over: Partial<TableEvent> & { _id: string }): TableEvent => ({
  ts: 1,
  kind: 'vitals',
  text: 'Nell · HP 8 → 5',
  actorId: 'nell',
  ...over
})

describe('pinnedRole (r2 B3)', () => {
  const made = event({
    _id: 'r1',
    ts: 1000,
    kind: 'role',
    text: 'Nell now mediates this Campaign',
    actorId: 'org',
    about: 'nell'
  })

  test('not for an Organiser who appointed themselves, nor once the table moved on', () => {
    expect(pinnedRole([{ ...made, actorId: 'nell' }], new Set(), 'nell', 2000)).toBeNull()
    const next = { ...made, _id: 'r2', ts: 1500, about: 'ash' }
    expect(pinnedRole([made, next], new Set(), 'nell', 2000)).toBeNull()
    expect(pinnedRole([made], new Set(), 'nell', 1000 + 8 * 24 * 60 * 60_000)).toBeNull()
  })
})

describe('gameOfPage', () => {
  test('which Campaign a page is, so an alert is never pinned over another Campaign’s', () => {
    const games = [
      { id: 'g1', root: '/campaigns/g1', pilotRoots: ['/pilots/p1'] },
      { id: 'g2', root: '/campaigns/g2', pilotRoots: [] }
    ]
    expect(gameOfPage('/campaigns/g2/mediate', games)).toBe('g2')
    expect(gameOfPage('/pilots/p1/play', games)).toBe('g1')
    expect(gameOfPage('/chassis/mule/', games)).toBeNull()
  })
})

describe('the one strip (r6 A1, r7 A1)', () => {
  const n = (key: string, rank: StackedNotice['rank'], ts: number) => ({
    key,
    rank,
    ts
  })

  test('one notice shows; the rest wait behind the count; with none the strip says nothing (r7 A2)', () => {
    const shown = shownNotices([n('gone', 'news', 900), n('stop', 'stop', 0)])
    expect(shown.top?.key).toBe('stop')
    expect(shown.rest.map(notice => notice.key)).toEqual(['gone'])
    expect(shownNotices([])).toEqual({ top: null, rest: [] })
  })
})

describe('the Mediator’s role taken back (r3 A4)', () => {
  test('whoever loses it is told once, never for their own hand over, never at first sight', () => {
    expect(lostRole(true, false, 'g1')).toBe(true)
    expect(lostRole(null, false, 'g1')).toBe(false)
    expect(lostRole(false, false, 'g1')).toBe(false)
    expect(lostRole(true, true, 'g1')).toBe(false)
    standingDownOnPurpose('g1')
    expect(lostRole(true, false, 'g1')).toBe(false)
    expect(lostRole(true, false, 'g1')).toBe(true)
    standingDownOnPurpose('g1')()
    expect(lostRole(true, false, 'g1')).toBe(true)
  })
})

describe('onGamePages', () => {
  test('a Campaign’s pages are its own and its pilots’', () => {
    const pages = (path: string) => onGamePages(path, '/campaigns/g1', ['/pilots/p1'])
    expect(pages('/campaigns/g1/')).toBe(true)
    expect(pages('/campaigns/g1/mediate')).toBe(true)
    expect(pages('/pilots/p1/play')).toBe(true)
    expect(pages('/pilots/p1')).toBe(true)
    expect(pages('/campaigns/g10')).toBe(false)
    expect(pages('/campaigns/g2')).toBe(false)
    expect(pages('/build/encounters/e1')).toBe(false)
    expect(pages('/pilots/p2/play')).toBe(false)
  })
})

test('the paused title wears its prefix once, and loses it on resume', () => {
  expect(pausedTitle('Play', 'Paused · ')).toBe('Paused · Play')
  expect(pausedTitle('Paused · Play', 'Paused · ')).toBe('Paused · Play')
  expect(resumedTitle('Paused · Play', 'Paused · ')).toBe('Play')
})

describe('gamesGone (r2 B4)', () => {
  const rust = { _id: 'g1', name: 'Rust Choir' }
  const coast = { _id: 'g2', name: 'Rust Coast' }

  test('a Campaign the viewer is in no longer is told once', () => {
    expect(gamesGone([rust, coast], [coast])).toEqual([rust])
    expect(gamesGone([coast], [coast])).toEqual([])
  })

  test('never their own leaving, and a leave that failed is forgotten', () => {
    leavingOnPurpose('g1')
    expect(gamesGone([rust], [])).toEqual([])
    leavingOnPurpose('g1')()
    expect(gamesGone([rust], [])).toEqual([rust])
  })
})
