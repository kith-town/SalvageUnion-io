import { describe, expect, test } from 'bun:test'
import type { GameActArgs, GameActName } from '../acts'
import { runAct } from '../acts'
import { isMirrored } from '../events'
import { MERGE_MS } from '../tableEvent'
import {
  AT,
  bodies,
  logged,
  MEDIATOR,
  op,
  PLAYER,
  profile,
  STRANGER,
  seat,
  startSession,
  table
} from './harness'

/** A table with PLAYER's pilot and mech, and acts run as the room's Durable Object runs them. */
function seated() {
  const made = table()
  const { room, gameId } = made
  room.units.create(PLAYER, { id: 'p1', kind: 'pilot', body: bodies.pilot('p1'), at: AT })
  room.units.create(PLAYER, { id: 'm1', kind: 'mech', body: bodies.mech('m1'), at: AT })
  const act = <N extends GameActName>(actor: string, name: N, args: GameActArgs<N>, at = AT) => {
    const before = room.events.before(name, args)
    const answer = runAct({ room, actor, gameId, at }, name, args)
    if (!answer.ok) throw new Error(answer.refusal)
    return room.events.after(actor, name, args, answer.value, before, at)
  }
  const texts = (actor = PLAYER) => room.events.list(actor).map(e => e.text)
  return { ...made, act, texts }
}

describe('standing in for an away player (ADR-069)', () => {
  test('each line the Mediator’s act writes says for whom, through a merge, and names them for Undo', () => {
    const { act, room } = seated()
    room.units.seeWhoIsHere(() => new Set([MEDIATOR]))
    const [hit] = act(MEDIATOR, 'submit', { ops: [op('p1', { currentHP: 5 })] }, AT + 1)
    expect(hit?.text).toEndWith(' · Med for Player')
    expect(hit?.standIn).toBe(PLAYER)
    const [nudged] = act(
      MEDIATOR,
      'submit',
      { ops: [op('p1', { currentHP: 4 }, { baseSeq: 1 })] },
      AT + 2
    )
    expect(nudged?.text).toEndWith(' · Med for Player')
  })

  test('a line is tagged by its own unit: a crawler’s in the same batch, or a present player’s, is not', () => {
    const { act, room } = seated()
    room.units.create(MEDIATOR, { id: 'c1', kind: 'crawler', body: bodies.crawler('c1'), at: AT })
    room.units.seeWhoIsHere(() => new Set([MEDIATOR]))
    const events = act(
      MEDIATOR,
      'submit',
      { ops: [op('p1', { currentHP: 5 }), op('c1', { currentSP: 3 })] },
      AT + 1
    )
    expect(events.map(e => e.standIn ?? null)).toEqual([PLAYER, null])
    const [own] = act(PLAYER, 'submit', { ops: [op('m1', { currentSP: 2 })] }, AT + 2)
    expect(own?.standIn).toBeUndefined()
  })
})

describe('the table’s events', () => {
  test('a Mediator appointed is a line about them; standing one down says nothing (r2 B3)', () => {
    const { act } = seated()
    const [event] = act(MEDIATOR, 'setMediator', { userId: PLAYER, mediator: true })
    expect(event).toMatchObject({
      kind: 'role',
      text: 'Player now mediates this Campaign',
      actorId: MEDIATOR,
      about: PLAYER
    })
    expect(act(PLAYER, 'setMediator', { userId: MEDIATOR, mediator: false })).toEqual([])
  })

  test('the Feed names people, never their role: a member with no name by their place (r7 A6)', () => {
    const { act, texts, code, room } = seated()
    act(STRANGER, 'redeem', { code, profile: { displayName: null, avatarUrl: null } }, AT + 1)
    const place = room.store.members().findIndex(m => m.userId === STRANGER) + 1
    expect(texts()[0]).toBe(`Player ${place} joined the Campaign`)
    // Where the role is the news, it is said.
    act(MEDIATOR, 'setMediator', { userId: PLAYER, mediator: true }, AT + 4)
    expect(texts()[0]).toBe('Player now mediates this Campaign')
  })

  test('a line written under a role reads under the name its person has now (r7 A6)', () => {
    const { texts, room } = seated()
    // As a line was stored before: its runner the role.
    room.store.rows(
      'insert into change_log (id, field, after, source, actor_id, ts) values (?, ?, ?, ?, ?, ?)',
      'old-1',
      'event',
      JSON.stringify({
        kind: 'downtime',
        text: 'Mediator ended Downtime',
        said: { by: ['Med', 'Mediator'] }
      }),
      'table',
      MEDIATOR,
      AT
    )
    expect(texts()[0]).toBe('Med ended Downtime')
  })

  test('a vital’s change is one line naming the unit, from and to', () => {
    const { act, texts } = seated()
    const [event] = act(PLAYER, 'submit', { ops: [op('p1', { currentHP: 6 })] })
    expect(event).toMatchObject({ kind: 'vitals', actorId: PLAYER })
    expect(texts()).toEqual(['p1 · HP 10 → 6'])
  })

  test('rapid repeats on one vital merge into the line they follow, keeping where it began', () => {
    const { act, texts, room } = seated()
    act(PLAYER, 'submit', { ops: [op('p1', { currentHP: 8 })] }, AT)
    const first = act(
      PLAYER,
      'submit',
      { ops: [op('p1', { currentHP: 7 }, { baseSeq: 1 })] },
      AT + 60_000
    )
    const second = act(
      PLAYER,
      'submit',
      { ops: [op('p1', { currentHP: 6 }, { baseSeq: 2 })] },
      AT + 61_000
    )
    const third = act(
      PLAYER,
      'submit',
      { ops: [op('p1', { currentHP: 5 }, { baseSeq: 3 })] },
      AT + 62_000
    )
    expect(second[0]?._id).toBe(first[0]?._id as string)
    expect(third[0]?.text).toBe('p1 · HP 8 → 5')
    expect(texts()).toEqual(['p1 · HP 8 → 5', 'p1 · HP 10 → 8'])
    // Past the window, or once the line is sealed (posted), a change starts a new line.
    act(
      PLAYER,
      'submit',
      { ops: [op('p1', { currentHP: 4 }, { baseSeq: 4 })] },
      AT + 62_000 + MERGE_MS + 1
    )
    expect(texts()[0]).toBe('p1 · HP 5 → 4')
    room.events.seal()
    act(
      PLAYER,
      'submit',
      { ops: [op('p1', { currentHP: 3 }, { baseSeq: 5 })] },
      AT + 62_000 + MERGE_MS + 2
    )
    expect(texts()[0]).toBe('p1 · HP 4 → 3')
    expect(texts()).toHaveLength(4)
  })

  test('separate hits stay separate lines: only a − / + nudge folds into the line before it (r2 I3)', () => {
    const { act, texts } = seated()
    const hp = (to: number, baseSeq: number, at: number) =>
      act(PLAYER, 'submit', { ops: [op('p1', { currentHP: to }, { baseSeq })] }, at)
    hp(10, 0, AT)
    // Two hits a second apart: 3, then a mistaken 7.
    const first = hp(7, 1, AT + 60_000)
    const second = hp(0, 2, AT + 61_000)
    expect(second[0]?._id).not.toBe(first[0]?._id as string)
    expect(texts().slice(0, 2)).toEqual(['p1 · HP 7 → 0', 'p1 · HP 10 → 7'])
    // A nudge after a hit starts its own line, and the next nudge folds into that one.
    hp(1, 3, AT + 62_000)
    hp(2, 4, AT + 63_000)
    expect(texts().slice(0, 3)).toEqual(['p1 · HP 0 → 2', 'p1 · HP 7 → 0', 'p1 · HP 10 → 7'])
    // A hit between nudges ends the nudged line: the nudge after it is a new one.
    hp(6, 5, AT + 64_000)
    hp(5, 6, AT + 65_000)
    expect(texts().slice(0, 3)).toEqual(['p1 · HP 6 → 5', 'p1 · HP 2 → 6', 'p1 · HP 0 → 2'])
  })

  test('a change Undo wrote says so, and no nudge folds into it (r3 B2)', () => {
    const { act, texts } = seated()
    const hp = (to: number, baseSeq: number, at: number, source = 'play') =>
      act(PLAYER, 'submit', { ops: [op('p1', { currentHP: to }, { baseSeq, source })] }, at)
    hp(7, 0, AT)
    hp(0, 1, AT + 1_000)
    // Undo writes the value before the last change, and its line is marked.
    const [undone] = hp(7, 2, AT + 2_000, 'play-undo')
    expect(undone?.text).toBe('p1 · HP 0 → 7 · Undo')
    // A nudge taken back is a line of its own too, never folded into the nudge.
    hp(6, 3, AT + 3_000)
    hp(7, 4, AT + 4_000, 'play-undo')
    hp(6, 5, AT + 5_000)
    expect(texts().slice(0, 4)).toEqual([
      'p1 · HP 7 → 6',
      'p1 · HP 6 → 7 · Undo',
      'p1 · HP 7 → 6',
      'p1 · HP 0 → 7 · Undo'
    ])
  })

  test('a mech’s line names its pilot: whoever is aboard, else whoever it is assigned to (r3 B2)', () => {
    const { act, texts, room } = seated()
    act(PLAYER, 'submit', { ops: [op('m1', { currentHeat: 1 })] }, AT)
    expect(texts()[0]).toBe('Mech m1 · Heat 0 → 1')
    room.units.drawLink(PLAYER, {
      type: 'mech-to-pilot',
      from: { type: 'mech', id: 'm1' },
      to: { type: 'pilot', id: 'p1' }
    })
    act(PLAYER, 'submit', { ops: [op('m1', { currentHeat: 3 }, { baseSeq: 1 })] }, AT + 1)
    expect(texts()[0]).toBe('Mech m1 (p1) · Heat 1 → 3')
    room.units.create(PLAYER, { id: 'p2', kind: 'pilot', body: bodies.pilot('p2'), at: AT })
    seat(room, 'p2', 'm1')
    act(PLAYER, 'submit', { ops: [op('m1', { currentHeat: 5 }, { baseSeq: 2 })] }, AT + 3)
    expect(texts()[0]).toBe('Mech m1 (p2) · Heat 3 → 5')
  })

  test('a vital never written reads its start: a pool its maximum, Heat 0 (L10)', () => {
    const { act, texts } = seated()
    act(PLAYER, 'submit', { ops: [op('m1', { currentHeat: 2 })] })
    act(PLAYER, 'submit', { ops: [op('m1', { currentSP: 3 }, { baseSeq: 1 })] }, AT + 1)
    const [sp, heat] = texts()
    expect(heat).toBe('Mech m1 · Heat 0 → 2')
    expect(sp).toMatch(/^Mech m1 · SP \d+ → 3$/)
  })

  test('a system damaged or repaired says so (L10)', () => {
    const { act, room, texts } = seated()
    seat(room, 'p1', 'm1')
    act(
      PLAYER,
      'submit',
      { ops: [op('m1', { systemConditions: { '50-cal-machine-gun': 'damaged' } })] },
      AT + 4
    )
    const [repaired] = act(
      PLAYER,
      'submit',
      {
        ops: [
          op(
            'm1',
            { systemConditions: { '50-cal-machine-gun': 'intact' }, moduleConditions: {} },
            { baseSeq: 1 }
          )
        ]
      },
      AT + 5
    )
    expect(repaired).toMatchObject({ kind: 'vitals', actorId: PLAYER })
    expect(texts()).toEqual([
      'Mech m1 (p1) · .50 Cal Machine Gun is repaired',
      'Mech m1 (p1) · .50 Cal Machine Gun is damaged'
    ])
  })

  test('a second copy is named as the first is, and taking one off moves its conditions without a word', () => {
    const { act, texts } = seated()
    const gun = '50-cal-machine-gun'
    act(PLAYER, 'submit', { ops: [op('m1', { systems: [gun, gun] })] }, AT + 1)
    act(
      PLAYER,
      'submit',
      { ops: [op('m1', { systemConditions: { [`${gun}#2`]: 'damaged' } }, { baseSeq: 1 })] },
      AT + 2
    )
    expect(texts()[0]).toContain('.50 Cal Machine Gun is damaged')
    const before = texts().filter(text => / is (damaged|repaired)/.test(text)).length
    act(
      PLAYER,
      'submit',
      {
        ops: [op('m1', { systems: [gun], systemConditions: { [gun]: 'damaged' } }, { baseSeq: 2 })]
      },
      AT + 3
    )
    expect(texts().filter(text => / is (damaged|repaired)/.test(text))).toHaveLength(before)
    // One op of two edits made offline: the part marked beside the one added is still said.
    const both = { systems: [gun, 'chainsaw-arm'], systemConditions: { [gun]: 'destroyed' } }
    act(PLAYER, 'submit', { ops: [op('m1', both, { baseSeq: 3 })] }, AT + 4)
    expect(texts()[0]).toContain('.50 Cal Machine Gun is destroyed')
  })

  test('an assignment taken away says whose it was, so their screen says it once (MD-23)', () => {
    const { act } = seated()
    const [unassigned] = act(MEDIATOR, 'unassign', { unitId: 'p1' }, AT + 1)
    expect(unassigned).toMatchObject({ kind: 'assign', text: 'p1 is unassigned' })
    expect(unassigned?.about).toBe(PLAYER)
    // Nobody held it: nobody to tell.
    const [given] = act(MEDIATOR, 'assign', { unitId: 'p1', userId: PLAYER }, AT + 2)
    expect(given?.about).toBeUndefined()
    const [moved] = act(MEDIATOR, 'assign', { unitId: 'p1', userId: MEDIATOR }, AT + 3)
    expect(moved?.about).toBe(PLAYER)
  })

  // r7 C9 (MD7-07): "flies" read as aboard; a Mech paired is parked until its pilot boards.
  test('a pilot paired with a mech: their Mech, parked; "assigned to" stays a person’s (r5 B14)', () => {
    const { act, texts } = seated()
    const link = {
      type: 'mech-to-pilot',
      from: { type: 'mech', id: 'm1' },
      to: { type: 'pilot', id: 'p1' }
    } as const
    act(PLAYER, 'drawLink', { link }, AT + 1)
    act(PLAYER, 'removeLink', { link }, AT + MERGE_MS + 2)
    expect(texts().slice(0, 2)).toEqual([
      'Mech m1 is no longer p1’s Mech',
      'Mech m1 is p1’s Mech, parked'
    ])
  })

  test('the same line said again at once is counted on the line it follows, not repeated', () => {
    const { act, texts } = seated()
    const [first] = act(MEDIATOR, 'assign', { unitId: 'p1', userId: PLAYER }, AT + 1)
    const [again] = act(MEDIATOR, 'assign', { unitId: 'p1', userId: PLAYER }, AT + 2)
    const [third] = act(MEDIATOR, 'assign', { unitId: 'p1', userId: PLAYER }, AT + 3)
    expect(again?._id).toBe(first?._id as string)
    expect(again?.text).toBe('p1 is assigned to Player ×2')
    expect(third?.text).toBe('p1 is assigned to Player ×3')
    expect(texts()).toEqual(['p1 is assigned to Player ×3'])
  })

  test('a Stop Sign already up or not up, say nothing', () => {
    const { act, texts } = seated()
    expect(act(MEDIATOR, 'safety.liftStop', undefined as never, AT + 4)).toEqual([])
    act(PLAYER, 'safety.showStop', undefined as never, AT + 5)
    expect(act(MEDIATOR, 'safety.showStop', undefined as never, AT + 6)).toEqual([])
    // An older one lifted, from a button in Discord: the one that is up stays.
    expect(act(PLAYER, 'safety.liftStop', { shownAt: AT }, AT + 7)).toEqual([])
    expect(texts()).toEqual(['The Stop Sign is up. Play is paused.'])
  })

  test('the Stop Sign names nobody, and only its lifting is mirrored as a line', () => {
    const { act } = seated()
    const [up] = act(PLAYER, 'safety.showStop', undefined as never)
    expect(up).toMatchObject({ kind: 'stop', actorId: null })
    expect(isMirrored(up as never)).toBe(false)
    // Lifted by its own shower: nobody named.
    const [own] = act(PLAYER, 'safety.liftStop', undefined as never, AT + 1)
    expect(own).toMatchObject({ actorId: null, text: 'The Stop Sign is lifted. Play resumes.' })
    expect(isMirrored(own as never)).toBe(true)
    // Lifted by the Mediator for someone else: the Feed says who lifted it (r5 A8).
    act(PLAYER, 'safety.showStop', undefined as never, AT + 2)
    const [down] = act(MEDIATOR, 'safety.liftStop', undefined as never, AT + 3)
    expect(down).toMatchObject({
      actorId: MEDIATOR,
      text: 'Med lifted the Stop Sign. Play resumes.'
    })
    expect(down?.about).toBeUndefined()
    expect(isMirrored(down as never)).toBe(true)
  })

  test('rolls and alerts are part of the one stream; a private roll is the Mediators’ only and never mirrored', () => {
    const { room, texts } = seated()
    const roll = (description: string, extra: object, ts: number) => ({
      entityType: 'game',
      field: 'roll',
      after: { description, ...extra },
      source: 'play',
      ts
    })
    room.log.append(PLAYER, [roll('p1 · Core Mechanic · 14 · Success', {}, AT + 1)])
    room.log.append(MEDIATOR, [roll('Mediator · Morale · 3', { private: true }, AT + 2)])
    logged(room, 'alert', 'Raiders close in', AT + 3)
    expect(texts(PLAYER)).toEqual(['Med · Raiders close in', 'p1 · Core Mechanic · 14 · Success'])
    const mediators = room.events.list(MEDIATOR)
    expect(mediators.map(e => e.kind)).toEqual(['alert', 'roll', 'roll'])
    // A Mediator's roll says whose it is: a player's screen toasts those alone (r2 C4).
    expect(room.events.list(PLAYER).map(e => e.mediator)).toEqual([undefined, undefined])
    expect(mediators.map(e => e.mediator)).toEqual([undefined, true, undefined])
    expect(mediators.filter(e => isMirrored(e))).toEqual([])
    expect(room.events.list(STRANGER)).toEqual([])
  })

  test('an Opposition roll reaches players without its names, until the Mediator revealed it (r2 B1)', () => {
    const { room, texts } = seated()
    const full = 'Mediator · Veteran · Green Laser Rifle (Veteran) · 9 · Tough Choice'
    const veiled = 'Mediator rolled · 9 · Tough Choice'
    logged(room, 'roll', { description: full, veiled }, AT + 1)
    // The room withholds the names: nothing a player is served carries them.
    expect(texts(PLAYER)).toEqual([veiled])
    expect(JSON.stringify(room.events.list(PLAYER))).not.toContain('Veteran')
    expect(room.events.list(PLAYER)[0]).not.toHaveProperty('veiled')
    // The Mediator reads the whole line, marked as one the players do not.
    expect(room.events.list(MEDIATOR)[0]).toMatchObject({ text: full, veiled: true })
    // One revealed while Play had its screens reads whole to the table, under its roller's name (r7 A6).
    logged(room, 'roll', { description: full, veiled, private: true, revealed: true }, AT + 2)
    const [shown] = room.events.list(PLAYER)
    expect(shown).toMatchObject({ text: full.replace('Mediator · ', 'Med · '), revealed: true })
    expect(shown).not.toHaveProperty('private')
    expect(shown).not.toHaveProperty('veiled')
  })

  test('after a hand over the new Mediator reads earlier private rolls under their roller’s name, never as the Mediator’s of today (r3 A2)', () => {
    const { room, act } = seated()
    room.log.append(MEDIATOR, [
      {
        entityType: 'game',
        field: 'roll',
        after: { description: 'Mediator · Warlord Vex · Rifle · 3 · Failure', private: true },
        source: 'play',
        ts: AT + 1
      }
    ])
    act(MEDIATOR, 'setMediator', { userId: PLAYER, mediator: true }, AT + 2)
    const name = room.store.member(MEDIATOR)?.displayName
    expect(name).toBeTruthy()
    const [crossed] = room.events.list(PLAYER).filter(e => e.kind === 'roll')
    expect(crossed).toMatchObject({
      text: `${name} · Warlord Vex · Rifle · 3 · Failure`,
      private: true,
      actorId: MEDIATOR
    })
    expect(crossed).not.toHaveProperty('mediator')
    // Whoever rolled it no longer mediates, so the room serves them nothing of it.
    expect(room.events.list(MEDIATOR).filter(e => e.kind === 'roll')).toEqual([])
  })

  test('a member removed is a line for the table, as their joining was (r3 A4)', () => {
    const { room, texts } = seated()
    const told = room.events.removed('d-org', PLAYER, AT + 1)
    expect(told).toMatchObject({ kind: 'leave', text: 'Player was removed from the Campaign' })
    expect(isMirrored(told)).toBe(true)
    expect(texts(MEDIATOR)).toEqual(['Player was removed from the Campaign'])
  })
})

describe('a late joiner reads the session (r6 A8)', () => {
  test('one who joins mid-session is served the session from its start, past the newest page', () => {
    const { act, texts, code, room } = seated()
    startSession(room, AT + 1)
    logged(room, 'event', { kind: 'session', text: 'Med started the group session' }, AT + 1)
    for (let i = 1; i <= 220; i += 1) {
      const at = AT + 2 + i * (MERGE_MS + 1)
      act(PLAYER, 'submit', { ops: [op('p1', { currentHP: i % 2 }, { baseSeq: i - 1 })] }, at)
    }
    act(STRANGER, 'redeem', { code, profile: profile('Cal') }, AT + 10 ** 9)
    expect(texts(STRANGER).at(-1)).toMatch(/started the group session$/)
    expect(texts(STRANGER).length).toBeGreaterThan(220)
  })
})
