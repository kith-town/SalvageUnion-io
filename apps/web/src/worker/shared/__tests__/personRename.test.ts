import { describe, expect, it } from 'bun:test'
import type { RoomDump } from 'kithtown/kith/worker/rooms'
import { leftBehind, NAME, renamed, sameRoom } from '../personRename'

const ROSA = '111111111111111111'
const TAM = 'account:0b0d3f7e-3c5e-4a52-9d6e-0a1b2c3d4e5f'
const ids = new Map([
  [ROSA, 'rosa-id'],
  [TAM, 'tam-id']
])
const dump = (tables: RoomDump['tables']): RoomDump => ({ format: 1, schema: 3, tables })
const cell = (value: string) => renamed(dump({ t: [{ c: value }] }), ids).dump.tables.t?.[0]?.c

describe('renaming people in a room’s storage', () => {
  it('replaces a name standing whole, wherever it is kept', () => {
    expect(cell(ROSA)).toBe('rosa-id')
    expect(cell(TAM)).toBe('tam-id')
    expect(cell(`account:${ROSA}`)).toBe('account:rosa-id')
    expect(cell(`account:${TAM}`)).toBe('account:tam-id')
    expect(cell(JSON.stringify({ kind: 'account', userId: TAM, [ROSA]: 1 }))).toBe(
      '{"kind":"account","userId":"tam-id","rosa-id":1}'
    )
    expect(cell(JSON.stringify({ body: JSON.stringify([ROSA, TAM]) }))).toBe(
      JSON.stringify({ body: JSON.stringify(['rosa-id', 'tam-id']) })
    )
  })

  it('leaves text, addresses, other people and other cells as they were', () => {
    for (const text of [
      `https://cdn.discordapp.com/avatars/${ROSA}/a.png`,
      `see <@${ROSA}> about it`,
      `${ROSA}1`,
      '222222222222222222',
      'account:0b0d3f7e-3c5e-4a52-9d6e-000000000000'
    ])
      expect(cell(text)).toBe(text)
    const before = dump({ t: [{ c: null, n: 111111111111111 }], empty: [] })
    expect(renamed(before, ids)).toEqual({ dump: before, places: [] })
  })

  it('says where an old name is left, but not in an avatar’s address or a mention', () => {
    const left = (c: string) => leftBehind(dump({ t: [{ c }] }), ids)
    expect(left(`by|${ROSA}`)).toEqual(['t.c'])
    // Somebody's own words are theirs.
    expect(left(JSON.stringify({ notes: `my id is ${ROSA}`, more: `${ROSA} is me` }))).toEqual([])
    expect(left(`https://cdn.discordapp.com/avatars/${ROSA}/a.png <@${ROSA}>`)).toEqual([])
  })

  it('knows a name by its shape', () => {
    expect([ROSA, TAM, `test:${'a'.repeat(64)}`].every(name => NAME.test(name))).toBe(true)
    expect(
      ['health', '0b0d3f7e-3c5e-4a52-9d6e-0a1b2c3d4e5f', `account:${ROSA}`].some(name =>
        NAME.test(name)
      )
    ).toBe(false)
  })
})

describe('comparing two rooms', () => {
  it('minds every cell, and not the order rows come in', () => {
    const a = dump({
      t: [
        { id: 'a', n: 1 },
        { id: 'b', n: null }
      ],
      u: []
    })
    const b = dump({
      u: [],
      t: [
        { n: null, id: 'b' },
        { n: 1, id: 'a' }
      ]
    })
    expect(sameRoom(a, b)).toBe(true)
    expect(
      sameRoom(
        a,
        dump({
          t: [
            { id: 'a', n: 2 },
            { id: 'b', n: null }
          ],
          u: []
        })
      )
    ).toBe(false)
    expect(sameRoom(a, { ...b, sequences: { t: 4 } })).toBe(false)
    expect(sameRoom(a, dump({ t: [{ id: 'a', n: 1 }], u: [] }))).toBe(false)
  })
})
