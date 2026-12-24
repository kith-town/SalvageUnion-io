/**
 * changeUndoToast: one line a number, and each change its own Undo (r3 B2).
 */
import { afterEach, describe, expect, test } from 'bun:test'
import { toast } from '../../components/containers/toast'
import { changeUndoToast } from '../changeUndoToast'
import { holdFloatingUndo } from '../floatingUndo'

const open = (id: string) =>
  toast.getToasts().filter(t => t.id === id && !('dismiss' in t && t.dismiss))

afterEach(() => toast.dismiss())

describe('one line a number', () => {
  test('a change puts its line up', () => {
    changeUndoToast({ id: 'n:a', label: 'EP', from: 10, to: 8, undo: () => {} })
    expect(open('n:a')).toHaveLength(1)
  })

  test('a second change replaces the line, and Undo takes back that change alone (r3 B2)', () => {
    const undone: number[] = []
    const undo = (value: number) => undone.push(value)
    // A 3-point hit, then a mistyped 12 that empties the pool.
    changeUndoToast({ id: 'n:b', label: 'SP', from: 9, to: 6, undo })
    changeUndoToast({ id: 'n:b', label: 'SP', from: 6, to: 0, undo })
    const lines = open('n:b')
    expect(lines).toHaveLength(1)
    const action = (lines[0] as { action?: { onClick: (e: never) => void } }).action
    action?.onClick(undefined as never)
    // Back to 6, where the hit left it: never to 9.
    expect(undone).toEqual([6])
  })

  test('beside a floating Undo the line only says what changed', () => {
    const release = holdFloatingUndo()
    changeUndoToast({ id: 'n:f', label: 'HP', from: 8, to: 7, undo: () => {} })
    release()
    expect(open('n:f')).toHaveLength(1)
    expect(open('n:f')[0]).not.toHaveProperty('action')
    changeUndoToast({ id: 'n:g', label: 'HP', from: 7, to: 6, undo: () => {} })
    expect(open('n:g')[0]).toHaveProperty('action')
  })

  test('a change that moves nothing shows no line', () => {
    changeUndoToast({ id: 'n:c', label: 'EP', from: 8, to: 8, undo: () => {} })
    expect(open('n:c')).toHaveLength(0)
  })

  test('Undo hands the keyboard back to the control that was used (r3 J4)', () => {
    const minus = document.createElement('button')
    document.body.append(minus)
    try {
      minus.focus()
      changeUndoToast({ id: 'n:d', label: 'HP', from: 8, to: 7, undo: () => {} })
      // The player moves to the toast; its Undo then goes away with it.
      minus.blur()
      const action = (open('n:d')[0] as { action?: { onClick: (e: never) => void } }).action
      action?.onClick(undefined as never)
      expect(document.activeElement).toBe(minus)
    } finally {
      minus.remove()
    }
  })

  // The line is up before the answer: a refusal beside "HP 8 → 7 · Undo" would be two stories.
  test('a change the server refuses takes its line down', async () => {
    const { useUnits } = await import('../../replica/units')
    const refused = (patch: object) =>
      expect(
        useUnits
          .getState()
          .update('pilot', 'gone', patch, { kind: 'manual', source: 'test' } as never)
      ).rejects.toThrow()
    changeUndoToast({ id: 'pilot:gone:currentHP', label: 'HP', from: 8, to: 7, undo: () => {} })
    // Another number of the same Pilot is a change of its own.
    await refused({ currentAP: 4 })
    expect(open('pilot:gone:currentHP')).toHaveLength(1)
    await refused({ currentHP: 7 })
    expect(open('pilot:gone:currentHP')).toHaveLength(0)
  })
})
