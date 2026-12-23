/**
 * r4 A5 (SB4-09): at 0 SP nothing said a Critical Damage roll was due, and
 * the change was not on the Feed. A vital that reaches 0 writes a Feed line
 * and leads the table's strip with a button that rolls its table, until the
 * roll lands (r7 A1, LG7-13: it was a toast that left on its own); off Play,
 * a toast says it; any other change is quiet.
 */
import { afterEach, describe, expect, test } from 'bun:test'
import type { Mech } from 'game-domain/schemas/mech'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactElement } from 'react'
import { toast } from '../../components/containers/toast'
import { forgetCriticalRolled, markCriticalRolled } from '../../lib/criticalRolls'
import type { PlayRoll } from '../playRolls.model'
import { clearPlayRolls, onPlayRoll, recordPlayRoll } from '../playRolls.model'
import { screenNoticesNow } from '../tableStripSlot.model'
import {
  clearDownResults,
  downResult,
  isDown,
  onPlayTableAsked,
  owedCriticalNotice,
  unitRisen,
  zeroUnit,
  zeroVitalNotice,
  zeroVitalTable
} from '../zeroVital.model'

const mech = { kind: 'mech', unit: { id: 'm-zero', name: 'Rig', chassisRef: 'mule' } } as const
const pilot = {
  kind: 'pilot',
  unit: { id: 'p-zero', name: 'Vex Marlow', callsign: 'Hex' }
} as const

const line = (id: string) => toast.getToasts().find(t => t.id === id)
/** The strip's notice for a Down unit, keyed as its toast was. */
const onStrip = (id: string) => screenNoticesNow().find(n => n.key === id)
const press = (id: string) => {
  const button = onStrip(id)?.actions as ReactElement<{ onClick: () => void }> | undefined
  button?.props.onClick()
  return button !== undefined
}

/** The notice's two buttons: roll it, already rolled. */
type Pressable = ReactElement<{ children: ReactElement<{ onClick: () => void }>[] }>

/** The mech's vital as Play opens on it, with its falls in its own Change Log and the table's rolls, in minutes. */
const owed = (
  current: number,
  { falls = [], rolls = [] }: { falls?: number[]; rolls?: { min: number; by?: string }[] } = {}
) =>
  owedCriticalNotice(mech, 'currentSP', current, {
    log: falls.map(min => ({ ts: min * 60_000, field: 'currentSP', state: 'applied' as const })),
    events: rolls.map(({ min, by = 'Hex' }) => ({
      ts: min * 60_000,
      kind: 'roll' as const,
      text: `${by} · Critical Damage · 14 · Core Damage`
    })),
    roller: 'Hex'
  })

describe('a vital at 0 says what happens next', () => {
  afterEach(() => {
    toast.dismiss()
    clearPlayRolls()
    clearDownResults()
  })

  test('which table: Critical Damage for a Mech’s SP, Critical Injury for a Pilot’s HP, none else', () => {
    expect(zeroVitalTable(mech, 'currentSP')).toEqual({ label: 'SP', table: 'Critical Damage' })
    expect(zeroVitalTable(pilot, 'currentHP')).toEqual({ label: 'HP', table: 'Critical Injury' })
    expect(zeroVitalTable(mech, 'currentEP')).toBeNull()
    expect(zeroVitalTable(pilot, 'currentAP')).toBeNull()
  })

  test('a Mech reaching 0 SP: a Feed line, and the strip leads with a button that asks for Critical Damage (r7 A1)', () => {
    const heard: PlayRoll[] = []
    const asked: string[] = []
    const stopRolls = onPlayRoll(roll => heard.push(roll))
    const stopAsked = onPlayTableAsked(name => asked.push(name))
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      expect(heard.map(r => r.label)).toEqual(['Rig · SP 6→0 · roll on Critical Damage'])
      expect(heard[0]?.rolls).toEqual([])
      // On the strip, never a toast that leaves on its own.
      expect(line('zero:m-zero:currentSP')).toBeUndefined()
      expect(onStrip('zero:m-zero:currentSP')).toMatchObject({ rank: 'down' })
      expect(press('zero:m-zero:currentSP')).toBe(true)
      expect(asked).toEqual(['Critical Damage'])
    } finally {
      stopRolls()
      stopAsked()
    }
  })

  test('the toast’s one press rolls the table; its result is kept on the unit until it rises (r5 A1)', () => {
    const asked: { name: string; roll: boolean }[] = []
    const stopAsked = onPlayTableAsked((name, ask) => asked.push({ name, roll: ask.roll }))
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      press('zero:m-zero:currentSP')
      expect(asked).toEqual([{ name: 'Critical Damage', roll: true }])
      // The Tables section rolls it, and Play records the roll.
      recordPlayRoll({
        tableName: 'Critical Damage',
        rolls: [18],
        label: 'Critical Damage',
        outcome: 'Core Damage'
      })
      expect(downResult('m-zero')).toBe('Critical Damage · 18 · Core Damage')
      // Repaired off 0: the result is not kept any more.
      zeroVitalNotice(mech, 'currentSP', 0, 3)
      expect(downResult('m-zero')).toBeNull()
    } finally {
      stopAsked()
    }
  })

  test('the result is shown once: the card names the row, and the strip lets go (r6 A4, r7 A1)', () => {
    const stopAsked = onPlayTableAsked(() => undefined)
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      press('zero:m-zero:currentSP')
      recordPlayRoll({
        tableName: 'Critical Damage',
        rolls: [19],
        label: 'Critical Damage',
        outcome: 'Core Damage: the whole row’s text, which the table marks'
      })
      expect(downResult('m-zero')).toBe('Critical Damage · 19 · Core Damage')
      expect(onStrip('zero:m-zero:currentSP')).toBeUndefined()
    } finally {
      stopAsked()
    }
  })

  test('a unit found at 0 on load is asked for its roll, until it is made', () => {
    const key = 'zero:m-zero:currentSP'
    const stopAsked = onPlayTableAsked(() => undefined)
    try {
      owed(3)
      expect(onStrip(key)).toBeUndefined()
      owed(0)
      expect(onStrip(key)).toMatchObject({ rank: 'down' })
      recordPlayRoll({ tableName: 'Critical Damage', rolls: [18], label: 'Critical Damage' })
      expect(onStrip(key)).toBeUndefined()
      // Made: the next load asks no more, until it falls again.
      owed(0)
      expect(onStrip(key)).toBeUndefined()
      zeroVitalNotice(mech, 'currentSP', 0, 3)
      zeroVitalNotice(mech, 'currentSP', 3, 0)
      expect(onStrip(key)).toMatchObject({ rank: 'down' })
    } finally {
      stopAsked()
    }
  })

  test('a roll the table holds counts once it follows the fall, signed by its player', () => {
    const key = 'zero:m-zero:currentSP'
    owed(0, { falls: [1], rolls: [{ min: 3 }] })
    expect(onStrip(key)).toBeUndefined()
    // Another player's roll on the same table is not this one's.
    owed(0, { falls: [1], rolls: [{ min: 3, by: 'Ash' }] })
    expect(onStrip(key)).toBeDefined()
    clearDownResults()
    // The roll was an earlier fall's: this one is still owed, however soon it came.
    owed(0, { falls: [3.5, 1], rolls: [{ min: 3 }] })
    expect(onStrip(key)).toBeDefined()
  })

  test('a roll made on another screen takes this one’s asking down', () => {
    const key = 'zero:m-zero:currentSP'
    owed(0)
    expect(onStrip(key)).toBeDefined()
    owed(0, { rolls: [{ min: Date.now() / 60_000 + 1 }] })
    expect(onStrip(key)).toBeUndefined()
  })

  test('an older roll leaves a fall just seen here asked for', () => {
    const key = 'zero:m-zero:currentSP'
    const stopAsked = onPlayTableAsked(() => undefined)
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      // Its log has yet to say so.
      owed(0, { rolls: [{ min: 3 }] })
      expect(onStrip(key)).toBeDefined()
    } finally {
      stopAsked()
    }
  })

  test('a fall elsewhere, after the roll this browser saw, is owed its own', () => {
    const key = 'zero:m-zero:currentSP'
    markCriticalRolled('m-zero')
    owed(0)
    expect(onStrip(key)).toBeUndefined()
    owed(0, { falls: [Date.now() / 60_000 + 5] })
    expect(onStrip(key)).toBeDefined()
  })

  test('a roll made on a slow clock still answers the fall it was made for', () => {
    const key = 'zero:m-zero:currentSP'
    const stopAsked = onPlayTableAsked(() => undefined)
    // The fall's log is stamped a minute ahead of this browser.
    const ahead = { falls: [Date.now() / 60_000 + 1] }
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      owed(0, ahead)
      expect(onStrip(key)).toBeDefined()
      recordPlayRoll({ tableName: 'Critical Damage', rolls: [18], label: 'Critical Damage' })
      owed(0, ahead)
      expect(onStrip(key)).toBeUndefined()
    } finally {
      stopAsked()
    }
  })

  test('healed on its sheet, the notice and the kept result go, and the next fall is asked for', () => {
    const key = 'zero:m-zero:currentSP'
    const stopAsked = onPlayTableAsked(() => undefined)
    try {
      owed(0)
      const buttons = onStrip(key)?.actions as Pressable | undefined
      buttons?.props.children[0]?.props.onClick()
      recordPlayRoll({ tableName: 'Critical Damage', rolls: [18], label: 'Critical Damage' })
      expect(downResult('m-zero')).not.toBeNull()
      forgetCriticalRolled('m-zero')
      expect(downResult('m-zero')).toBeNull()
      owed(0)
      expect(onStrip(key)).toBeDefined()
      unitRisen(mech, 'currentSP')
      expect(onStrip(key)).toBeUndefined()
    } finally {
      stopAsked()
    }
  })

  test('one roll answers for one unit: the one whose button was pressed', () => {
    const other = { kind: 'mech', unit: { ...mech.unit, id: 'm-two', name: 'Dig' } } as const
    const stopAsked = onPlayTableAsked(() => undefined)
    const roll = () =>
      recordPlayRoll({ tableName: 'Critical Damage', rolls: [18], label: 'Critical Damage' })
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 0)
      zeroVitalNotice(other, 'currentSP', 6, 0)
      press('zero:m-zero:currentSP')
      roll()
      expect(onStrip('zero:m-zero:currentSP')).toBeUndefined()
      roll()
      expect(onStrip('zero:m-two:currentSP')).toBeUndefined()
    } finally {
      stopAsked()
    }
  })

  test('Down is a vital at 0; an unset one reads full', () => {
    expect(isDown(0)).toBe(true)
    expect(isDown(3)).toBe(false)
    expect(isDown(null)).toBe(false)
    expect(isDown(undefined)).toBe(false)
  })

  test('a Pilot reaching 0 HP names Critical Injury, by callsign', () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    try {
      zeroVitalNotice(pilot, 'currentHP', 2, 0)
      expect(heard.map(r => r.label)).toEqual(['Hex · HP 2→0 · roll on Critical Injury'])
    } finally {
      stop()
    }
  })

  test('with no Tables section listening a toast says it, with no button', () => {
    zeroVitalNotice(mech, 'currentSP', 3, 0)
    const said = line('zero:m-zero:currentSP')
    expect(said).toBeTruthy()
    expect(said && 'action' in said ? said.action : undefined).toBeUndefined()
    expect(onStrip('zero:m-zero:currentSP')).toBeUndefined()
  })

  test('the strip lets go when the unit rises (r7 A1)', () => {
    const stopAsked = onPlayTableAsked(() => undefined)
    try {
      zeroVitalNotice(pilot, 'currentHP', 2, 0)
      expect(onStrip('zero:p-zero:currentHP')?.title).toBe(
        'Hex is at 0 HP: roll on Critical Injury.'
      )
      zeroVitalNotice(pilot, 'currentHP', 0, 3)
      expect(onStrip('zero:p-zero:currentHP')).toBeUndefined()
    } finally {
      stopAsked()
    }
  })

  test('a change that does not end at 0, or began there, says nothing', () => {
    const heard: PlayRoll[] = []
    const stop = onPlayRoll(roll => heard.push(roll))
    try {
      zeroVitalNotice(mech, 'currentSP', 6, 2)
      zeroVitalNotice(mech, 'currentSP', 0, 0)
      zeroVitalNotice(mech, 'currentEP', 4, 0)
      zeroVitalNotice(null, 'currentSP', 4, 0)
      expect(heard).toEqual([])
      expect(toast.getToasts().filter(t => String(t.id).startsWith('zero:'))).toEqual([])
    } finally {
      stop()
    }
  })

  test('the unit is read from the store; a crawler has no such roll', () => {
    const store = {
      get: (kind: 'pilot' | 'mech', id: string) =>
        kind === 'mech' && id === 'm-zero' ? (mech.unit as unknown as Mech) : (null as Pilot | null)
    }
    expect(zeroUnit(store, 'mech', 'm-zero')?.kind).toBe('mech')
    expect(zeroUnit(store, 'pilot', 'nobody')).toBeNull()
    expect(zeroUnit(store, 'crawler', 'c1')).toBeNull()
  })
})
