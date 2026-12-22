import { describe, expect, test } from 'bun:test'
import {
  cockpitPath,
  ENTITY_KINDS,
  gamePath,
  isEntityKind,
  isSheetKind,
  kindOf,
  mediatePath,
  publicPath,
  sheetPath,
  TABLE_OF_KIND
} from '../entityKinds'

describe('kinds and tables', () => {
  test('every kind maps to its table and back', () => {
    for (const kind of ENTITY_KINDS) {
      expect(kindOf(TABLE_OF_KIND[kind])).toBe(kind)
    }
  })

  test('a kind is one of the four, never an inherited key', () => {
    expect(isEntityKind('npc')).toBe(true)
    expect(isEntityKind('pattern')).toBe(false)
    expect(isEntityKind('toString')).toBe(false)
  })

  test('a sheet kind is one a player fields: never an NPC', () => {
    expect(isSheetKind('crawler')).toBe(true)
    expect(isSheetKind('npc')).toBe(false)
    expect(isSheetKind('toString')).toBe(false)
  })
})

describe('app addresses', () => {
  test('the live sheet, the public page, the Campaign and its Cockpits', () => {
    expect(sheetPath('mech', 'm1')).toBe('/mechs/m1')
    expect(sheetPath('npc', 'n1')).toBe('/npcs/n1')
    expect(publicPath('npc', 'n1')).toBe('/p/npc/n1')
    expect(publicPath('pattern', 'pat-1')).toBe('/p/pattern/pat-1')
    // The short address every shared link already carries (ADR-032).
    expect(
      publicPath('pilot', '0a1b2c3d-4e5f-4789-abcd-ef0123456789', 'Rook "Ironside" Vance')
    ).toBe('/p/pilot/rook-ironside-vance-0a1b2c3d4e5f')
    expect(gamePath('g1')).toBe('/campaigns/g1')
    expect(mediatePath('g1')).toBe('/campaigns/g1/mediate')
    expect(cockpitPath('p1')).toBe('/pilots/p1/play')
  })

  test('an id is one path segment', () => {
    expect(sheetPath('pilot', 'a/b c')).toBe('/pilots/a%2Fb%20c')
    expect(cockpitPath('a/b')).toBe('/pilots/a%2Fb/play')
  })
})
