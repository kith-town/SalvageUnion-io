import { describe, expect, test } from 'bun:test'
import { mechFixture, pilotFixture } from '../../components/__tests__/fixtures'
import type { Injury } from '../../lib/rules/injuries'
import { mechTakeBack, pilotTakeBack } from '../downtimeUndo.model'

const minor: Injury = { severity: 'minor', note: '' }
const major: Injury = { severity: 'major', note: '' }

describe('a Downtime step’s Undo on the pilot', () => {
  test('a mark made since stays, beside the ones the step cleared', () => {
    const before = pilotFixture({ id: 'p', currentHP: 4, usedToggles: { motto: true } })
    const patch = { currentHP: 10, usedToggles: {} }
    const now = { ...before, ...patch, usedToggles: { keepsake: true } }
    expect(pilotTakeBack(before, patch)?.patch({ get: () => now })).toEqual({
      currentHP: 4,
      usedToggles: { motto: true, keepsake: true }
    })
  })

  test('a mark pressed on and off again since is back as it was before the step', () => {
    const before = pilotFixture({ id: 'p', usedToggles: { motto: true } })
    const patch = { usedToggles: {} }
    const now = { ...before, usedToggles: { motto: false } }
    expect(pilotTakeBack(before, patch)?.patch({ get: () => now })).toEqual({
      usedToggles: { motto: true }
    })
  })

  test('an injury taken since stays, beside the ones the step healed', () => {
    const before = pilotFixture({ id: 'p', injuries: [minor, minor, major] })
    const patch = { injuries: [major] }
    const now = { ...before, injuries: [major, major] }
    expect(pilotTakeBack(before, patch)?.patch({ get: () => now })).toEqual({
      injuries: [minor, minor, major, major]
    })
  })
})

describe('a Downtime step’s Undo on the mech', () => {
  const before = mechFixture({
    id: 'm',
    currentSP: 4,
    systems: ['red-laser', 'red-laser', 'chainsaw-arm'],
    modules: [],
    systemConditions: { 'red-laser#2': 'damaged', 'chainsaw-arm': 'damaged' }
  })
  const patch = { currentSP: 10, systemConditions: {} }

  test('a mark goes back on its copy, beside any made since', () => {
    const now = { ...before, ...patch, systemConditions: { 'red-laser': 'destroyed' as const } }
    expect(mechTakeBack(before, patch)?.patch({ get: () => now })).toEqual({
      currentSP: 4,
      systemConditions: {
        'red-laser': 'destroyed',
        'red-laser#2': 'damaged',
        'chainsaw-arm': 'damaged'
      }
    })
  })

  test('a copy gone since: its part’s marks stay as they are, the others go back', () => {
    const now = { ...before, ...patch, systems: ['red-laser', 'chainsaw-arm'] }
    expect(mechTakeBack(before, patch)?.patch({ get: () => now })).toEqual({
      currentSP: 4,
      systemConditions: { 'chainsaw-arm': 'damaged' }
    })
  })

  test('a condition and a hit taken since stay', () => {
    const hurt = { ...before, conditions: ['Chassis Damaged', 'Prone'] }
    const mended = { currentSP: 10, conditions: ['Prone'] }
    const now = { ...hurt, currentSP: 7, conditions: ['Prone', 'Vulnerable'] }
    expect(mechTakeBack(hurt, mended)?.patch({ get: () => now })).toEqual({
      currentSP: 1,
      conditions: ['Prone', 'Vulnerable', 'Chassis Damaged']
    })
  })
})
