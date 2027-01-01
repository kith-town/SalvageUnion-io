/**
 * Whether a change of this tab's stands to be taken back, which the floating
 * Undo shows: after any write, a transfer too; not lost to an answer the log
 * gave before a newer write; and asked again when the room comes back.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { acceptingRooms, roomAnswer, roomOps } from '../../../../test/roomsStub'
import { crawlerFixture, mechFixture } from '../../../components/__tests__/fixtures'
import { SESSION_KEY } from '../../../lib/auth/storedSession'
import { copyNow } from '../../../lib/cargo/mountsBack'
import { fakeIndexedDb } from '../../../replica/__tests__/fakeIndexedDb'
import { resetStores } from '../../../replica/__tests__/resetStores'
import { withSignedInBackend } from '../../../replica/__tests__/signedInBackend'
import { applyAgain } from '../../../replica/asideEdits'
import { onStoodBack } from '../../../replica/madeHere'
import { flushOutbox, forgetOutbox, refusedEdits } from '../../../replica/outbox'
import { keepOutbox } from '../../../replica/persist'
import {
  LIVE_SHEET_MANUAL,
  SHEET_AUTO,
  SHEET_UNDO_SOURCE,
  sheetUndo
} from '../../../replica/provenance'
import { RoomDeclined, roomsHeard } from '../../../replica/roomSocket'
import { setSyncStatus, WritesBlockedOffline } from '../../../replica/sync'
import { useUnits } from '../../../replica/units'
import { logChanges, reversal } from '../changeLog.model'
import { useSheetUndo } from '../sheetUndo.model'

withSignedInBackend()

beforeEach(() => {
  resetStores()
  forgetOutbox()
  acceptingRooms()
})

afterEach(() => {
  acceptingRooms()
  forgetOutbox()
})

const ID = 'm-standing'
const tick = () => new Promise(settle => setTimeout(settle, 0))

const watching = (kind: 'mech' | 'crawler', id: string) =>
  renderHook(() =>
    useSheetUndo({
      kind,
      id,
      gameId: null,
      storeState: useUnits.getState(),
      defaults: {},
      blocked: false
    })
  )

async function sheet() {
  await useUnits.getState().adopt('mech', mechFixture({ id: ID, currentSP: 10, currentEP: 5 }))
  return watching('mech', ID)
}

const hurt = (currentSP: number) =>
  useUnits.getState().update('mech', ID, { currentSP }, LIVE_SHEET_MANUAL)

/** The room's log from the ops it took, newest first, one row a field. */
const logOfRoom = async () =>
  roomOps
    .flatMap(({ ops }) => ops)
    .reverse()
    .flatMap(op =>
      Object.entries(op.patch as Record<string, unknown>)
        .filter(([field]) => field !== 'updatedAt')
        .map(([field, after]) => ({
          _id: `${op.id}:${field}`,
          ts: op.at,
          kind: op.kind,
          field,
          before: field === 'currentEP' ? 5 : 10,
          after,
          source: op.source,
          state: 'applied'
        }))
    )

describe('a change stands to be taken back', () => {
  test('after a transfer, as after a write', async () => {
    const { result, unmount } = await sheet()
    await act(async () => {})
    expect(result.current.standing).toBe(false)
    await act(async () => {
      await useUnits
        .getState()
        .transfer(
          { updates: [{ type: 'mech', id: ID, patch: { currentSP: 7 } }] },
          LIVE_SHEET_MANUAL
        )
    })
    expect(result.current.standing).toBe(true)
    unmount()
  })

  test('and says so once it is, and once it is made again, by its op', async () => {
    const { result, unmount } = await sheet()
    const heard: [readonly string[], boolean][] = []
    const stop = onStoodBack((ops, back) => heard.push([ops, back]))
    roomAnswer.act = logOfRoom
    await act(async () => void (await hurt(6)))
    const op = roomOps.at(-1)?.ops.at(-1)?.id ?? ''
    await act(async () => void (await result.current.undoLast()))
    expect(heard).toEqual([[[op], true]])
    await act(async () => {
      result.current.redoLast()
      await tick()
    })
    expect(heard.at(-1)).toEqual([[op], false])
    stop()
    unmount()
  })

  test('though the log answered, late, for before the newest write', async () => {
    const { result, unmount } = await sheet()
    let answer: (rows: unknown[]) => void = () => undefined
    roomAnswer.act = () =>
      new Promise(resolve => {
        answer = resolve
      })
    await act(async () => {
      const looked = result.current.look()
      await tick()
      await hurt(6)
      answer([])
      await looked
    })
    expect(result.current.standing).toBe(true)
    // Asked again as the write settled: that answer has it.
    await act(async () => {
      answer(await logOfRoom())
      await tick()
    })
    expect(result.current.standing).toBe(true)
    // Asked once more, with nothing in the log to take back, a press says so and it goes.
    await act(async () => {
      const undone = result.current.undoLast()
      await tick()
      answer([])
      await undone
    })
    expect(result.current.standing).toBe(false)
    unmount()
  })

  test('through an undo the room refuses: it still stands, with nothing to redo', async () => {
    const { result, unmount } = await sheet()
    await act(async () => {
      await hurt(4)
    })
    roomAnswer.act = logOfRoom
    roomAnswer.submit = async () => {
      throw new RoomDeclined('refused')
    }
    await act(async () => {
      await result.current.undoLast()
      await tick()
    })
    expect(useUnits.getState().get('mech', ID)?.currentSP).toBe(4)
    expect(result.current.standing).toBe(true)
    expect(result.current.redoNext).toBeNull()
    unmount()
  })

  test('the log is asked again as the room opens', async () => {
    const { unmount } = await sheet()
    await act(async () => {
      await hurt(5)
    })
    let asked = 0
    roomAnswer.act = async () => {
      asked += 1
      return []
    }
    await act(async () => roomsHeard())
    expect(asked).toBe(1)
    unmount()
    roomsHeard()
    expect(asked).toBe(1)
  })

  test('back online, an edit made offline is named only once it is up, and is the one taken back', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await hurt(9)
      setSyncStatus('offline')
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      setSyncStatus('live')
      await result.current.look()
    })
    // The log knows only the older change: it is neither named nor taken back.
    expect(result.current.next).toBeUndefined()
    await act(async () => result.current.undoLast())
    expect(useUnits.getState().get('mech', ID)?.currentSP).toBe(9)
    expect(result.current.standing).toBe(true)
    await act(async () => {
      await flushOutbox()
      await tick()
    })
    expect(result.current.next).toContain('EP')
    await act(async () => result.current.undoLast())
    expect(useUnits.getState().get('mech', ID)).toMatchObject({ currentSP: 9, currentEP: 5 })
    unmount()
  })

  /** Hold each batch sent until it is let go, one at a time. */
  const holding = () => {
    const held: (() => void)[] = []
    roomAnswer.submit = () => new Promise(resolve => held.push(() => resolve(undefined)))
    return async () => {
      held.shift()?.()
      await tick()
    }
  }

  test('a change made while Undo waits for the last one is not taken back', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    const next = holding()
    await act(async () => {
      const first = hurt(9)
      await tick()
      const undone = result.current.undoLast()
      const second = useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await next()
      await next()
      await Promise.all([first, second, undone])
    })
    expect(useUnits.getState().get('mech', ID)).toMatchObject({ currentSP: 9, currentEP: 4 })
    expect(result.current.standing).toBe(true)
    unmount()
  })

  test('an Undo pressed for a change then refused takes back none before it', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
    })
    let refuse: () => void = () => undefined
    roomAnswer.submit = () =>
      new Promise((_, reject) => {
        refuse = () => reject(new RoomDeclined('refused'))
      })
    await act(async () => {
      const refused = hurt(9).catch(() => undefined)
      await tick()
      const undone = result.current.undoLast()
      roomAnswer.submit = async () => undefined
      refuse()
      await Promise.all([refused, undone])
    })
    expect(useUnits.getState().get('mech', ID)).toMatchObject({ currentSP: 10, currentEP: 4 })
    unmount()
  })

  test('nor one pressed as the refusal arrives, before the log has named another', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await tick()
    })
    roomAnswer.submit = async () => {
      throw new RoomDeclined('refused')
    }
    await act(async () => {
      await hurt(9).catch(() => undefined)
      roomAnswer.submit = async () => undefined
      await result.current.undoLast()
      await tick()
    })
    expect(useUnits.getState().get('mech', ID)?.currentEP).toBe(4)
    expect(result.current.next).toContain('EP')
    unmount()
  })

  test('a change taken back on another screen is not swapped for the one before it', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await hurt(9)
      await tick()
    })
    expect(result.current.next).toContain('SP')
    const theirs = roomOps.at(-1)?.ops.at(-1)?.id ?? ''
    roomAnswer.act = async () => [
      {
        _id: 'theirs:currentSP',
        ts: Date.now(),
        kind: 'manual',
        field: 'currentSP',
        before: 9,
        after: 10,
        source: sheetUndo(theirs).source,
        state: 'applied'
      },
      ...(await logOfRoom())
    ]
    await act(async () => {
      await result.current.undoLast()
      await tick()
    })
    expect(useUnits.getState().get('mech', ID)?.currentEP).toBe(4)
    // Named now, it is the next press's.
    expect(result.current.next).toContain('EP')
    unmount()
  })

  test('an Undo of one change, already on its way back, takes back no other', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await hurt(9)
      await tick()
    })
    const op = roomOps.at(-1)?.ops.at(-1)?.id ?? ''
    await act(async () => {
      await result.current.undoLast(op)
      expect(await result.current.undoLast(op)).toBe(false)
    })
    expect(useUnits.getState().get('mech', ID)).toMatchObject({ currentSP: 10, currentEP: 4 })
    unmount()
  })

  test('an Undo still waiting as the sheet is left is dropped', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    const next = holding()
    await act(async () => {
      const saved = hurt(9)
      await tick()
      const undone = result.current.undoLast()
      unmount()
      await next()
      await Promise.all([saved, undone])
    })
    expect(useUnits.getState().get('mech', ID)?.currentSP).toBe(9)
  })

  test('on a sheet opened while its last change is still being saved', async () => {
    const before = await sheet()
    before.unmount()
    roomAnswer.act = logOfRoom
    const next = holding()
    const saved = hurt(8)
    await tick()
    const { result, unmount } = watching('mech', ID)
    await act(async () => tick())
    expect(result.current.standing).toBe(false)
    await act(async () => {
      await next()
      await saved
      await tick()
    })
    expect(result.current.standing).toBe(true)
    unmount()
  })

  test('taken back though another sheet’s offline edit is stuck going up', async () => {
    const { result, unmount } = await sheet()
    const other = 'm-other'
    await useUnits.getState().adopt('mech', mechFixture({ id: other, currentSP: 10 }))
    roomAnswer.act = logOfRoom
    await act(async () => {
      await hurt(9)
      setSyncStatus('offline')
      await useUnits.getState().update('mech', other, { currentSP: 3 }, LIVE_SHEET_MANUAL)
      setSyncStatus('live')
    })
    const next = holding()
    const flushed = flushOutbox()
    await act(async () => {
      await tick()
      void result.current.undoLast()
      await tick()
    })
    expect(roomOps.length).toBe(1)
    await act(async () => {
      await next()
      await next()
      await flushed
    })
    expect(useUnits.getState().get('mech', ID)?.currentSP).toBe(10)
    unmount()
  })

  test('an offline undo the room refuses later leaves its change standing, with nothing to redo', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await hurt(9)
    })
    roomAnswer.submit = async () => {
      setSyncStatus('offline')
      throw new WritesBlockedOffline('unanswered')
    }
    await act(async () => result.current.undoLast())
    expect(result.current.redoNext).not.toBeNull()
    roomAnswer.submit = async () => {
      throw new RoomDeclined('refused')
    }
    setSyncStatus('live')
    await act(async () => {
      await flushOutbox()
      await tick()
    })
    expect(result.current.redoNext).toBeNull()
    expect(result.current.next).toContain('SP')
    unmount()
  })

  test('a change on its way back is not taken back twice for another edit refused meanwhile', async () => {
    const { result, unmount } = await sheet()
    const before = ['red-laser', 'green-laser']
    await useUnits.getState().adopt('mech', mechFixture({ id: ID, systems: before }))
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { systems: ['red-laser'] }, LIVE_SHEET_MANUAL)
    })
    const [change] = logChanges((await logOfRoom()).map(row => ({ ...row, before })) as never, {})
    if (change === undefined) throw new Error('the log has no change')
    let answer: () => void = () => undefined
    roomAnswer.submit = () =>
      new Promise(resolve => {
        answer = () => resolve(undefined)
      })
    // Another tab's, which this one reads off the device.
    const realIdb = (globalThis as { indexedDB?: unknown }).indexedDB
    ;(globalThis as { indexedDB?: unknown }).indexedDB = fakeIndexedDb().indexedDB
    localStorage.setItem(SESSION_KEY, 'u1')
    const op = { id: 'other-tab', unitId: ID, baseSeq: null, at: 1, kind: 'manual', source: 'test' }
    const write = { unit: 'mech', gameId: null, op: { ...op, patch: { currentEP: 4 } }, made: 1 }
    await act(async () => {
      const first = result.current.reverse(change, reversal(change, {}))
      await tick()
      await keepOutbox([{ id: op.id, made: 1, write: { ...write, refused: 'refused' } }], [])
      await flushOutbox()
      expect(refusedEdits()).toHaveLength(1)
      const second = result.current.reverse(change, reversal(change, {}))
      answer()
      await first
      await tick()
      answer()
      await second
    })
    localStorage.removeItem(SESSION_KEY)
    ;(globalThis as { indexedDB?: unknown }).indexedDB = realIdb
    expect(useUnits.getState().get('mech', ID)?.systems).toEqual(before)
    unmount()
  })

  test('nor one whose undo waits to go up behind the edit refused', async () => {
    const { result, unmount } = await sheet()
    const before = ['red-laser', 'green-laser']
    await useUnits.getState().adopt('mech', mechFixture({ id: ID, systems: before }))
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { systems: ['red-laser'] }, LIVE_SHEET_MANUAL)
    })
    const [change] = logChanges((await logOfRoom()).map(row => ({ ...row, before })) as never, {})
    if (change === undefined) throw new Error('the log has no change')
    // The line dies as an edit goes, so it waits as sent, and the undo behind it.
    roomAnswer.submit = async () => {
      setSyncStatus('offline')
      throw new WritesBlockedOffline('unanswered')
    }
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentEP: 4 }, LIVE_SHEET_MANUAL)
      await result.current.reverse(change, reversal(change, {}))
    })
    roomAnswer.submit = async ops => {
      if (!ops[0]?.source.startsWith(SHEET_UNDO_SOURCE)) throw new RoomDeclined('refused')
      return undefined
    }
    // Before the log is read again.
    roomAnswer.act = () => new Promise(() => undefined)
    setSyncStatus('live')
    await act(async () => {
      await flushOutbox()
      await result.current.reverse(change, reversal(change, {}))
    })
    expect(useUnits.getState().get('mech', ID)?.systems).toEqual(before)
    unmount()
  })

  test('an offline undo of an added part, refused later, leaves its copy counted as on', async () => {
    const { result, unmount } = await sheet()
    const before = useUnits.getState().get('mech', ID)?.systems ?? []
    roomAnswer.act = async () => (await logOfRoom()).map(row => ({ ...row, before: before, ts: 1 }))
    const systems = [...before, 'red-laser']
    await act(async () => {
      await useUnits.getState().update('mech', ID, { systems }, LIVE_SHEET_MANUAL)
    })
    roomAnswer.submit = async () => {
      setSyncStatus('offline')
      throw new WritesBlockedOffline('unanswered')
    }
    await act(async () => result.current.undoLast())
    expect(copyNow(ID, 'red-laser', 2, 0)).toBe(1)
    roomAnswer.submit = async () => {
      throw new RoomDeclined('refused')
    }
    setSyncStatus('live')
    await act(async () => {
      await flushOutbox()
      await tick()
    })
    expect(copyNow(ID, 'red-laser', 2, 0)).toBe(2)
    // Applied again, it lands, and its copy is off after all.
    const [edit] = refusedEdits()
    if (edit === undefined) throw new Error('nothing was kept')
    roomAnswer.submit = async () => undefined
    await act(async () => {
      await useUnits.getState().adopt('mech', mechFixture({ id: ID, systems }))
      await applyAgain(edit, () => ({ systems: before }))
      await tick()
    })
    expect(copyNow(ID, 'red-laser', 2, 0)).toBe(1)
    unmount()
  })

  test('nor after a delete the room refuses, with no change made', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = async name => {
      if (name === 'removeUnit') throw new RoomDeclined('refused')
      return []
    }
    await act(async () => {
      await useUnits
        .getState()
        .delete('mech', ID)
        .catch(() => undefined)
      await tick()
    })
    expect(result.current.standing).toBe(false)
    unmount()
  })

  test('nor after an edit refused before the room opened, once it opens', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.open = false
    setSyncStatus('syncing')
    await act(async () => {
      await hurt(9).catch(() => undefined)
      await tick()
    })
    setSyncStatus('live')
    roomAnswer.open = true
    roomAnswer.act = async () => []
    await act(async () => {
      roomsHeard()
      await tick()
    })
    expect(result.current.standing).toBe(false)
    unmount()
  })

  test('named with what an absent field stands for now, not as the sheet opened', async () => {
    await useUnits.getState().adopt('mech', mechFixture({ id: ID, currentSP: 10 }))
    const { result, rerender, unmount } = renderHook(
      ({ currentSP }) =>
        useSheetUndo({
          kind: 'mech',
          id: ID,
          gameId: null,
          storeState: useUnits.getState(),
          defaults: { currentSP },
          blocked: false
        }),
      { initialProps: { currentSP: 10 } }
    )
    rerender({ currentSP: 15 })
    roomAnswer.act = async () => (await logOfRoom()).map(line => ({ ...line, before: undefined }))
    await act(async () => {
      await hurt(14)
      await tick()
    })
    expect(result.current.next).toContain('15')
    unmount()
  })

  test('nor after a change the sheet made by itself', async () => {
    const { result, unmount } = await sheet()
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('mech', ID, { currentSP: 9 }, SHEET_AUTO)
      await tick()
    })
    expect(result.current.standing).toBe(false)
    unmount()
  })

  // A crawler's edits never wait in the outbox, so an undo of one can go unanswered.
  test.each([
    ['keeps its Redo where it landed', true],
    ['has no Redo where it did not', false]
  ])('an undo never answered %s', async (_, landed) => {
    await useUnits.getState().adopt('crawler', crawlerFixture({ id: 'c-standing', currentSP: 10 }))
    const { result, unmount } = watching('crawler', 'c-standing')
    roomAnswer.act = logOfRoom
    await act(async () => {
      await useUnits.getState().update('crawler', 'c-standing', { currentSP: 4 }, LIVE_SHEET_MANUAL)
    })
    roomAnswer.submit = async ops => {
      if (landed) roomOps.push({ gameId: null, ops, replayed: false })
      roomAnswer.open = false
      throw new WritesBlockedOffline('unanswered')
    }
    await act(async () => {
      await result.current.undoLast()
      await tick()
    })
    expect(result.current.redoNext).not.toBeNull()
    roomAnswer.open = true
    await act(async () => {
      roomsHeard()
      await tick()
    })
    expect(result.current.redoNext === null).toBe(!landed)
    expect(result.current.standing).toBe(!landed)
    unmount()
  })
})
