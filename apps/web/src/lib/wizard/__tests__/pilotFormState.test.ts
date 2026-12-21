/** Unit tests for the pilot wizard form-state mappers. */

import { describe, expect, it } from 'bun:test'
import { pilotMaxHP } from 'salvageunion-reference/rules'
import {
  EMPTY_PILOT_FORM_STATE,
  pilotFormToCreateInput,
  pilotFormToUpdatePatch,
  storedPilotNames
} from '../pilotFormState'

describe('pilotFormToUpdatePatch', () => {
  it('trims string fields', () => {
    const patch = pilotFormToUpdatePatch({
      ...EMPTY_PILOT_FORM_STATE,
      name: '  Mira  ',
      callsign: ' Sparks '
    })
    expect(patch.name).toBe('Mira')
    expect(patch.callsign).toBe('Sparks')
  })

  it('a blank Name is the Callsign (r7 F7: the Callsign is required)', () => {
    const patch = pilotFormToUpdatePatch({
      ...EMPTY_PILOT_FORM_STATE,
      name: ' ',
      callsign: ' Sparks '
    })
    expect(patch.name).toBe('Sparks')
    expect(patch.callsign).toBe('Sparks')
  })

  it('the ruling switches back: Name required, a blank Callsign is the Name (r6 F5)', () => {
    expect(storedPilotNames({ name: ' Mira ', callsign: ' ' }, 'name')).toEqual({
      name: 'Mira',
      callsign: 'Mira'
    })
  })
})

describe('pilotFormToCreateInput', () => {
  it('seeds a fresh pilot at full base HP/AP with empty live-play state', () => {
    const input = pilotFormToCreateInput({
      ...EMPTY_PILOT_FORM_STATE,
      name: 'Mira Voss',
      callsign: 'Sparks',
      classId: 'class-engineer'
    })
    expect(input.schemaVersion).toBe(1)
    expect(input.currentHP).toBe(10)
    expect(input.currentAP).toBe(5)
    expect(input.conditions).toEqual([])
    expect(input.classRef).toBe('class-engineer')
    // No partner-granting equipment, so the field stays absent entirely.
    expect(input).not.toHaveProperty('partners')
  })

  it('seeds current HP/AP at the derived max, so a max-raising ability starts filled', () => {
    const input = pilotFormToCreateInput({
      ...EMPTY_PILOT_FORM_STATE,
      name: 'Mira Voss',
      callsign: 'Sparks',
      abilities: ['bionic-arms']
    })
    // Bionic Arms is +2 max HP; a new pilot is created at that max, not at 10.
    expect(input.currentHP).toBe(pilotMaxHP({ abilities: ['bionic-arms'] }))
    expect(input.currentHP).toBe(12)
    expect(input.currentAP).toBe(5)
  })

  it('grants a live partner for equipment carrying a stat block, not an inert card', () => {
    const input = pilotFormToCreateInput({
      ...EMPTY_PILOT_FORM_STATE,
      name: 'Mira Voss',
      callsign: 'Sparks',
      classId: 'class-engineer',
      equipment: ['cutting-torch', 'survey-drone']
    })
    expect(input.partners).toHaveLength(1)
    expect(input.partners?.[0]?.hostRef).toBe('survey-drone')
    // `equipment` resolves the PLAYER's Survey Drone, never the opposition
    // stat block of the same name in drones.json.
    expect(input.partners?.[0]?.hostSchema).toBe('equipment')
    // Ordinary gear stays ordinary gear.
    expect(input.equipment).toContain('cutting-torch')
  })
})
