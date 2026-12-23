/**
 * The outbox (ADR-063 decision 9), the client half: offline, an edit to the
 * player's own sheet is held and waits; a crawler edit or a move is still
 * refused; back live, what waits goes up to its room, one op per unit, and
 * one the room declines is answered with why.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { acceptingRooms, roomActs, roomAnswer, roomOps } from '../../../test/roomsStub'
import { crawlerFixture, pilotFixture } from '../../components/__tests__/fixtures'

/** Each op the rooms took. */
const sent = () => roomOps.flatMap(({ ops }) => ops)

const { RoomDeclined } = await import('../roomSocket')
const { holdGames } = await import('../myGames')
const { flushOutbox, forgetOutbox, sendTransfer, waitingUnits } = await import('../outbox')
const { LONG_LIST, sendChangeLog } = await import('../sendRolls')
const { hold, serve } = await import('../replica')
const { SHEET_AUTO } = await import('../provenance')
const { serveTableState } = await import('../tableState')
const { resetSync, setSyncStatus, WritesBlockedOffline } = await import('../sync')
const { useUnits } = await import('../units')
const { resetStores } = await import('./resetStores')

const TXN = { kind: 'manual', source: 'test' } as const

beforeEach(async () => {
  resetStores()
  forgetOutbox()
  acceptingRooms()
  const units = useUnits.getState()
  await units.adopt('pilot', pilotFixture({ id: 'p1', callsign: 'Before', name: 'Before' }))
  await units.adopt('crawler', crawlerFixture({ id: 'c1', name: 'Before' }))
  setSyncStatus('offline')
})

afterEach(() => {
  resetSync()
  forgetOutbox()
  acceptingRooms()
  holdGames(null)
})

describe('offline', () => {
  test('an edit to your own pilot is held, and nothing is sent', async () => {
    await useUnits.getState().update('pilot', 'p1', { callsign: 'Offline' }, TXN)

    expect(useUnits.getState().get('pilot', 'p1')?.callsign).toBe('Offline')
    expect(sent()).toEqual([])
  })

  test('a crawler edit is still refused', async () => {
    await expect(
      useUnits.getState().update('crawler', 'c1', { name: 'Offline' }, TXN)
    ).rejects.toBeInstanceOf(WritesBlockedOffline)
  })

  test('a move is still refused: a container is Campaign-wide', async () => {
    await expect(
      useUnits.getState().update('pilot', 'p1', { gameId: 'g1' }, TXN)
    ).rejects.toBeInstanceOf(WritesBlockedOffline)
  })
})

describe('back live', () => {
  test('the unit’s edits go up as one replay, and nothing waits after', async () => {
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'One' }, TXN)
    await units.update('pilot', 'p1', { callsign: 'Two', name: 'Renamed' }, TXN)
    setSyncStatus('live')

    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => [op.unitId, op.patch.callsign, op.patch.name])).toEqual([
      ['p1', 'Two', 'Renamed']
    ])
    expect(await flushOutbox()).toEqual([])
    expect(sent()).toHaveLength(1)
  })

  test('a declined op is answered with why', async () => {
    await useUnits.getState().update('pilot', 'p1', { callsign: 'Late' }, TXN)
    roomAnswer.submit = async () => {
      throw new RoomDeclined('That sheet is no longer yours')
    }
    setSyncStatus('live')

    expect(await flushOutbox()).toEqual(['That sheet is no longer yours'])
  })

  test('a call while one is under way tells its refusals once', async () => {
    await useUnits.getState().update('pilot', 'p1', { callsign: 'Late' }, TXN)
    roomAnswer.submit = async () => {
      throw new RoomDeclined('That sheet is no longer yours')
    }
    setSyncStatus('live')

    const [first, second] = await Promise.all([flushOutbox(), flushOutbox()])
    expect(first).toEqual(['That sheet is no longer yours'])
    expect(second).toEqual([])
  })

  test('each op goes up marked as replayed, so the room takes it only on your own units', async () => {
    await useUnits.getState().update('pilot', 'p1', { callsign: 'Offline' }, TXN)
    setSyncStatus('live')
    await flushOutbox()
    expect(roomOps.map(batch => batch.replayed)).toEqual([true])
  })

  test('an edit made while its op is in flight goes up as an op of its own', async () => {
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'First' }, TXN)
    setSyncStatus('live')
    // The room applies the first op, but its answer never arrives: offline again.
    let editDuringSend: Promise<unknown> = Promise.resolve()
    roomAnswer.submit = async () => {
      setSyncStatus('offline')
      editDuringSend = units.update('pilot', 'p1', { name: 'Second' }, TXN)
      await editDuringSend
      throw new Error('Connection lost')
    }
    await flushOutbox()
    await editDuringSend

    acceptingRooms()
    setSyncStatus('live')
    await flushOutbox()
    // Folded into the first, the second edit would carry its id, which the room skips.
    const [first, second] = sent()
    expect(first?.patch).toMatchObject({ callsign: 'First' })
    expect(first?.patch.name).toBeUndefined()
    expect(second?.patch).toMatchObject({ name: 'Second' })
    expect(second?.id).not.toBe(first?.id)
  })

  test('an op for a Campaign whose room is not open waits without holding up the rest', async () => {
    const units = useUnits.getState()
    await units.adopt('pilot', pilotFixture({ id: 'p2', callsign: 'Away', gameId: 'g-gone' }))
    await units.update('pilot', 'p2', { callsign: 'Stuck' }, TXN)
    await units.update('pilot', 'p1', { callsign: 'Shelf' }, TXN)
    roomAnswer.open = gameId => gameId !== 'g-gone'
    setSyncStatus('live')

    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => op.patch.callsign)).toEqual(['Shelf'])

    acceptingRooms()
    await flushOutbox()
    expect(sent().map(op => op.patch.callsign)).toEqual(['Stuck'])
  })

  test('an op for a Campaign the player is no longer in is told as declined, and dropped', async () => {
    const units = useUnits.getState()
    await units.adopt('pilot', pilotFixture({ id: 'p2', callsign: 'Away', gameId: 'g-gone' }))
    await units.update('pilot', 'p2', { callsign: 'Lost' }, TXN)
    await units.update('pilot', 'p1', { callsign: 'Shelf' }, TXN)
    roomAnswer.open = gameId => gameId !== 'g-gone'
    holdGames(['g-other'])
    setSyncStatus('live')

    expect(await flushOutbox()).toEqual(['its Campaign has ended, or you are no longer in it'])
    expect(sent().map(op => op.patch.callsign)).toEqual(['Shelf'])

    acceptingRooms()
    expect(await flushOutbox()).toEqual([])
    expect(sent()).toEqual([])
  })

  test('an op for a hidden Campaign waits, and follows its unit once that is in the Training Bay (kith.md §9)', async () => {
    const units = useUnits.getState()
    await units.adopt('pilot', pilotFixture({ id: 'p2', callsign: 'Away', gameId: 'g-hid' }))
    await units.update('pilot', 'p2', { callsign: 'Kept' }, TXN)
    roomAnswer.open = gameId => gameId !== 'g-hid'
    holdGames(['g-other'], ['g-hid'])
    setSyncStatus('live')
    expect(await flushOutbox()).toEqual([])
    expect(sent()).toEqual([])

    const row = pilotFixture({ id: 'p2', callsign: 'Away' })
    serve('account', ['pilot'], [{ table: 'pilot', row, version: 1, headSeq: 0 } as never])
    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => op.patch.callsign)).toEqual(['Kept'])
  })

  test('an op made in the Training Bay follows its unit back to a Campaign shown again', async () => {
    const pilot = pilotFixture({ id: 'p3', callsign: 'Home' })
    const served = [{ table: 'pilot', row: pilot, version: 1, headSeq: 0 }] as never
    serve('account', ['pilot'], served)
    await useUnits.getState().update('pilot', 'p3', { callsign: 'Kept' }, TXN)
    roomAnswer.open = gameId => gameId === null
    setSyncStatus('live')
    // Back online: the Training Bay has let it go, and its Campaign has not said it holds it.
    serve('account', ['pilot'], [])
    holdGames(['g-back'])
    expect(await flushOutbox()).toEqual([])
    expect(sent()).toEqual([])

    roomAnswer.open = () => true
    serve('game:g-back', ['pilot'], served)
    expect(await flushOutbox()).toEqual([])
    expect(roomOps.map(({ gameId }) => gameId)).toEqual(['g-back'])
  })

  test('a send that fails keeps the op for next time', async () => {
    await useUnits.getState().update('pilot', 'p1', { callsign: 'Kept' }, TXN)
    setSyncStatus('live')
    roomAnswer.submit = async () => {
      throw new Error('Connection lost')
    }
    expect(await flushOutbox()).toEqual([])

    acceptingRooms()
    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => op.patch.callsign)).toEqual(['Kept'])
  })

  test('the app’s own write never folds with the player’s edits', async () => {
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'Mine' }, TXN)
    await units.update('pilot', 'p1', { name: 'Added' }, SHEET_AUTO)
    await units.update('pilot', 'p1', { callsign: 'Mine too' }, TXN)
    setSyncStatus('live')
    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => op.source)).toEqual(['test', 'live-sheet-auto', 'test'])
  })
})

describe('a line that dies with an edit in flight', () => {
  /** The room takes the op and never answers; the tab then learns it is offline. */
  const dies = () => {
    roomAnswer.submit = () => {
      queueMicrotask(() => setSyncStatus('offline'))
      return new Promise(() => {})
    }
    setSyncStatus('live')
  }
  /** `p1` as the account room serves it, its callsign last written at `headSeq`. */
  const served = (body: object, headSeq: number, fieldSeqs: Record<string, number>) =>
    serve(
      'account',
      [],
      [
        {
          table: 'pilot',
          row: { ...pilotFixture({ id: 'p1' }), ...body },
          version: headSeq,
          headSeq,
          fieldSeqs
        }
      ]
    )

  test('your own edit is held, and goes again under its own id', async () => {
    dies()
    await useUnits.getState().update('pilot', 'p1', { callsign: 'In flight' }, TXN)
    expect(useUnits.getState().get('pilot', 'p1')?.callsign).toBe('In flight')
    // It may have landed, so a later edit never folds into it.
    await useUnits.getState().update('pilot', 'p1', { name: 'Later' }, TXN)

    acceptingRooms()
    setSyncStatus('live')
    expect(await flushOutbox()).toEqual([])
    expect(sent().map(op => [op.patch.callsign, op.patch.name])).toEqual([
      ['In flight', undefined],
      [undefined, 'Later']
    ])
  })

  /** Two edits, the first in flight as the line died; the room holds `after` once the first lands. */
  const secondBase = async (second: object, after: () => void) => {
    served({}, 5, {})
    dies()
    await useUnits.getState().update('pilot', 'p1', { callsign: 'One' }, TXN)
    await useUnits.getState().update('pilot', 'p1', second, TXN)
    acceptingRooms()
    roomAnswer.submit = async () => {
      if (roomOps.length === 0) after()
      return undefined
    }
    setSyncStatus('live')
    await flushOutbox()
    return sent().map(op => op.baseSeq)
  }

  test('a second edit to the same field is made on top of the first, not refused for it', async () => {
    expect(
      await secondBase({ callsign: 'Two' }, () => served({ callsign: 'One' }, 6, { callsign: 6 }))
    ).toEqual([5, 6])
  })

  test('but never over what somebody else has written since', async () => {
    const theirs = () => served({ callsign: 'Theirs' }, 7, { callsign: 7 })
    expect(await secondBase({ callsign: 'Two' }, theirs)).toEqual([5, 5])
  })

  test('nor over another field they have written', async () => {
    const theirs = () => served({ callsign: 'One', name: 'Theirs' }, 7, { callsign: 6, name: 7 })
    expect(await secondBase({ callsign: 'Two', name: 'Mine' }, theirs)).toEqual([5, 5])
  })

  test('an edit to a crewmate’s sheet is not taken for your own: nobody knows whether it landed', async () => {
    serve(
      'game:g1',
      [],
      [
        {
          table: 'pilot',
          row: pilotFixture({ id: 'p9', gameId: 'g1' }),
          version: 1,
          headSeq: 1,
          owner: 'someone-else'
        }
      ]
    )
    dies()
    await expect(
      useUnits.getState().update('pilot', 'p9', { callsign: 'Stood in' }, TXN)
    ).rejects.toMatchObject({ reason: 'unanswered' })
    expect(await waitingUnits()).toEqual([])
  })

  test('a transfer in flight holds up nothing made after it', async () => {
    dies()
    const units = useUnits.getState()
    const op = { id: 't1', unitId: 'p1', baseSeq: null, at: 1, kind: 'manual' as const }
    await expect(
      sendTransfer([
        { unit: 'pilot', gameId: null, op: { ...op, source: 'test', patch: { name: 'T' } } }
      ])
    ).rejects.toMatchObject({ reason: 'unanswered' })
    await units.update('pilot', 'p1', { callsign: 'After' }, TXN)
    expect(await waitingUnits()).toEqual([{ unit: 'pilot', id: 'p1' }])
  })

  test('an edit never folds into one older than what was sent since', async () => {
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'A' }, TXN)
    dies()
    await units.update('pilot', 'p1', { name: 'B' }, TXN)
    await units.update('pilot', 'p1', { name: 'C' }, TXN)
    acceptingRooms()
    setSyncStatus('live')
    await flushOutbox()
    expect(sent().map(op => op.patch.name ?? op.patch.callsign)).toEqual(['A', 'B', 'C'])
  })

  test('a room that opens midway takes a unit’s edits from the oldest, never a newer one first', async () => {
    const units = useUnits.getState()
    await units.adopt('pilot', pilotFixture({ id: 'p2', gameId: 'g1' }))
    await units.update('pilot', 'p2', { callsign: 'Older' }, TXN)
    await units.update('pilot', 'p1', { callsign: 'Shelf' }, TXN)
    dies()
    await units.update('pilot', 'p2', { callsign: 'Newer' }, TXN)
    acceptingRooms()
    let g1Open = false
    roomAnswer.open = gameId => gameId !== 'g1' || g1Open
    roomAnswer.submit = async () => {
      g1Open = true
      return undefined
    }
    setSyncStatus('live')
    await flushOutbox()
    expect(sent().map(op => op.patch.callsign)).toEqual(['Shelf'])
    await flushOutbox()
    expect(sent().map(op => op.patch.callsign)).toEqual(['Shelf', 'Older', 'Newer'])
  })

  test('an edit sent behind an older one waiting follows it too', async () => {
    served({}, 5, {})
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'A' }, TXN)
    dies()
    await units.update('pilot', 'p1', { callsign: 'B' }, TXN)
    acceptingRooms()
    roomAnswer.submit = async () => {
      if (roomOps.length === 0) served({ callsign: 'A' }, 6, { callsign: 6 })
      return undefined
    }
    setSyncStatus('live')
    await flushOutbox()
    expect(sent().map(op => op.baseSeq)).toEqual([5, 6])
  })

  test('an edit that waits stays on the sheet, over what the room sent meanwhile', async () => {
    served({}, 5, {})
    dies()
    const write = useUnits.getState().update('pilot', 'p1', { callsign: 'Mine' }, TXN)
    served({ name: 'Theirs' }, 6, { name: 6 })
    await write
    expect(useUnits.getState().get('pilot', 'p1')).toMatchObject({
      callsign: 'Mine',
      name: 'Theirs'
    })
  })

  test('nor does it hide what somebody else wrote there: the room will refuse it', async () => {
    served({}, 5, {})
    dies()
    const write = useUnits.getState().update('pilot', 'p1', { callsign: 'Mine' }, TXN)
    served({ callsign: 'Theirs' }, 6, { callsign: 6 })
    await write
    expect(useUnits.getState().get('pilot', 'p1')?.callsign).toBe('Theirs')
  })

  test('an edit queued while another is going up goes up in the same flush', async () => {
    const units = useUnits.getState()
    await units.update('pilot', 'p1', { callsign: 'First' }, TXN)
    setSyncStatus('live')
    roomAnswer.submit = async () => {
      if (roomOps.length > 0) return undefined
      setSyncStatus('offline')
      await units.update('pilot', 'p1', { name: 'Second' }, TXN)
      setSyncStatus('live')
      return undefined
    }
    await flushOutbox()
    expect(sent()).toHaveLength(2)
    expect(await waitingUnits()).toEqual([])
  })

  test('with no word on who wrote a field since, a later edit is not moved past it', async () => {
    served({}, 5, {})
    dies()
    await useUnits.getState().update('pilot', 'p1', { callsign: 'One' }, TXN)
    await useUnits.getState().update('pilot', 'p1', { name: 'Two' }, TXN)
    acceptingRooms()
    resetStores()
    hold('pilot', pilotFixture({ id: 'p1', callsign: 'One', name: 'Theirs' }), {
      version: 7,
      headSeq: 7
    })
    setSyncStatus('live')
    await flushOutbox()
    expect(sent().map(op => op.baseSeq)).toEqual([5, 5])
  })
})

describe('a roll sent and never answered', () => {
  const roll = {
    gameId: 'g1',
    entityType: 'game' as const,
    entityId: 'g1',
    ts: 77,
    kind: 'manual' as const,
    field: 'roll',
    before: null,
    after: { description: 'A roll' },
    source: 'play'
  }
  const appended = () => roomActs.filter(a => a.name === 'changeLog.appendChangeLog').length
  const unanswered = async () => {
    setSyncStatus('live')
    roomAnswer.act = async () => {
      throw new WritesBlockedOffline('unanswered')
    }
    expect(await sendChangeLog([roll])).toBe(false)
    acceptingRooms()
  }
  const rolls = (rows: object[]) =>
    serveTableState('game:g1', {
      rolls: rows.map((body, i) => ({
        appId: `r${i}`,
        body: body as Record<string, unknown>,
        updatedAt: 1
      }))
    })

  test('is not written twice when it had landed', async () => {
    await unanswered()
    rolls([{ _id: 'r1', ts: 77, source: 'play', description: 'A roll', actorName: null }])
    expect(await sendChangeLog([roll])).toBe(true)
    expect(appended()).toBe(0)
  })

  test('one the room refused is not taken for landed', async () => {
    setSyncStatus('live')
    roomAnswer.act = async () => {
      throw new RoomDeclined('Saving is paused')
    }
    const refused = { ...roll, ts: 78 }
    expect(await sendChangeLog([refused])).toBe(false)
    acceptingRooms()
    rolls([{ _id: 'r1', ts: 78, source: 'play', description: 'A roll', actorName: null }])
    expect(await sendChangeLog([refused])).toBe(true)
    expect(appended()).toBe(1)
  })

  test('leaves another roll of the same moment to be sent', async () => {
    await unanswered()
    rolls([{ _id: 'r1', ts: 77, source: 'play', description: 'A roll', actorName: null }])
    expect(await sendChangeLog([roll, { ...roll, after: { description: 'Another' } }])).toBe(true)
    expect(appended()).toBe(1)
  })

  test('is not sent again once a long list of newer rolls hides whether it landed', async () => {
    await unanswered()
    rolls(
      Array.from({ length: LONG_LIST }, (_, i) => ({
        _id: `n${i}`,
        ts: 100 + i,
        source: 'play',
        description: 'Newer',
        actorName: null
      }))
    )
    expect(await sendChangeLog([roll])).toBe(true)
    expect(appended()).toBe(0)
  })

  test('is sent again when it had not', async () => {
    await unanswered()
    rolls([])
    expect(await sendChangeLog([roll])).toBe(true)
    expect(appended()).toBe(1)
  })
})
