/**
 * The replica on the device, through IndexedDB itself (`persist.ts`'s own
 * storage, the one a browser runs): rows and the outbox's waiting ops survive
 * a reload for the account that kept them, another account's copy is dropped
 * unread, and a database that refuses costs only the device's copy.
 */

import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { pilotFixture } from '../../components/__tests__/fixtures'
import { SESSION_KEY } from '../../lib/auth/storedSession'
import {
  dropFromDevice,
  keepOnDevice,
  keepOutbox,
  readOutbox,
  resetPersist,
  setReplicaStorage
} from '../persist'
import { getView, hold } from '../replica'
import { fakeIndexedDb } from './fakeIndexedDb'
import { resetStores } from './resetStores'

const realIdb = (globalThis as { indexedDB?: unknown }).indexedDB
let device: ReturnType<typeof fakeIndexedDb>

/** One op as the outbox keeps it, its record under its own id. */
const put = (id: string, made = 1) => ({ id, made, write: { id } })

/** Let the write queue drain. */
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

/** The page reloads: memory is gone, the device is not. */
function reload() {
  resetPersist()
  resetStores()
}

beforeEach(() => {
  resetStores()
  setReplicaStorage(null)
  device = fakeIndexedDb()
  ;(globalThis as { indexedDB?: unknown }).indexedDB = device.indexedDB
  localStorage.setItem(SESSION_KEY, 'u1')
})

afterEach(async () => {
  resetPersist()
  await settle()
  ;(globalThis as { indexedDB?: unknown }).indexedDB = realIdb
  localStorage.removeItem(SESSION_KEY)
})

const holdPilot = (id: string, name: string) =>
  hold('pilot', pilotFixture({ id, name }), { version: 2, headSeq: 1 })

/** The pilots on screen, by name. */
const onScreen = () =>
  getView()
    .pilots.map(p => p.name)
    .sort()

describe('the device’s copy, in IndexedDB', () => {
  test('a row held on one load is on screen at the next, for the same account', async () => {
    await keepOnDevice('u1')
    holdPilot('p1', 'Kept')
    await settle()
    expect(device.stores.get('meta')?.get('account')).toBe('u1')
    expect([...(device.stores.get('rows')?.keys() ?? [])]).toEqual(['pilot:p1'])

    reload()
    expect(onScreen()).toEqual([])
    await keepOnDevice('u1')
    expect(onScreen()).toEqual(['Kept'])
    // Every transaction closed the database it opened.
    expect(device.state.closes).toBe(device.state.opens)
  })

  test('another account’s copy is dropped unread', async () => {
    await keepOnDevice('u1')
    holdPilot('p1', 'Theirs')
    await settle()

    reload()
    await keepOnDevice('u2')
    expect(onScreen()).toEqual([])
    expect(device.stores.get('rows')?.size).toBe(0)
    expect(device.stores.get('meta')?.size).toBe(0)
  })

  test('signing out drops the rows and the stamp', async () => {
    await keepOnDevice('u1')
    holdPilot('p1', 'Kept')
    await settle()
    await dropFromDevice()
    expect(device.stores.get('rows')?.size).toBe(0)
    expect(device.stores.get('meta')?.has('account')).toBe(false)
  })

  test('a lapsed session keeps the waiting edits for the same account, and only for it', async () => {
    localStorage.setItem(SESSION_KEY, 'u1')
    await keepOnDevice('u1')
    holdPilot('p1', 'Kept')
    await settle()
    await keepOutbox([put('w1')])
    await dropFromDevice({ keepWaiting: true })
    expect(device.stores.get('rows')?.size).toBe(0)
    expect(device.stores.get('meta')?.has('account')).toBe(false)

    reload()
    expect(await readOutbox()).toEqual([{ id: 'w1' }])
    localStorage.setItem(SESSION_KEY, 'u2')
    expect(await readOutbox()).toEqual([])
  })

  test('signing out on purpose drops the waiting edits too', async () => {
    localStorage.setItem(SESSION_KEY, 'u1')
    await keepOutbox([put('w1')])
    await dropFromDevice()
    expect(await readOutbox()).toEqual([])
  })

  test('a database that will not open starts from the server alone, and keeps nothing', async () => {
    device.state.refuse = 'open'
    await keepOnDevice('u1')
    holdPilot('p1', 'On screen')
    await settle()
    expect(onScreen()).toEqual(['On screen'])
    expect(device.stores.size).toBe(0)
  })

  test('a write the database aborts costs only the device’s copy', async () => {
    await keepOnDevice('u1')
    device.state.refuse = 'transaction'
    holdPilot('p1', 'On screen')
    await settle()
    expect(onScreen()).toEqual(['On screen'])
    // The queue is not stuck behind the failure: the next write lands.
    device.state.refuse = null
    holdPilot('p2', 'Later')
    await settle()
    expect(device.stores.get('rows')?.has('pilot:p2')).toBe(true)
  })

  test('with no IndexedDB at all, nothing is kept and nothing throws', async () => {
    ;(globalThis as { indexedDB?: unknown }).indexedDB = undefined
    await keepOnDevice('u1')
    holdPilot('p1', 'On screen')
    await settle()
    await dropFromDevice()
    expect(onScreen()).toEqual(['On screen'])
    expect(await readOutbox()).toBeNull()
    await keepOutbox([put('w1')])
    expect(device.state.opens).toBe(0)
  })
})

describe('the outbox’s waiting ops, beside the rows', () => {
  test('are read back for the account whose session is on the device', async () => {
    await keepOutbox([put('w2', 2), put('w1')])
    expect(await readOutbox<{ id: string }>()).toEqual([{ id: 'w1' }, { id: 'w2' }])
  })

  test('are empty for another account, and not read for nobody', async () => {
    await keepOutbox([put('w1')])
    localStorage.setItem(SESSION_KEY, 'u2')
    expect(await readOutbox()).toEqual([])
    localStorage.removeItem(SESSION_KEY)
    expect(await readOutbox()).toBeNull()
    await keepOutbox([put('w9')])
    expect([...(device.stores.get('meta')?.keys() ?? [])]).toEqual(['outbox:w1'])
  })

  test('are each a record of their own: one goes and the rest stay', async () => {
    await keepOutbox([put('w1')])
    await keepOutbox([put('w2', 2)])
    await keepOutbox([put('w3', 3)], ['w1'])
    expect(await readOutbox<{ id: string }>()).toEqual([{ id: 'w2' }, { id: 'w3' }])
  })

  test('kept the old way, all under one key, are still read, and kept the new way', async () => {
    await keepOnDevice('u1')
    holdPilot('p1', 'Kept')
    await settle()
    const old = [{ op: { id: 'w1' } }, { op: { id: 'w2' } }]
    device.stores.get('meta')?.set('outbox', { account: 'u1', writes: old })
    // Each says when it was made, so the outbox still sends them in order.
    const now = [
      { op: { id: 'w1' }, made: 0 },
      { op: { id: 'w2' }, made: 1 }
    ]
    expect(await readOutbox<unknown>()).toEqual(now)
    expect(device.stores.get('meta')?.has('outbox')).toBe(false)
    expect(await readOutbox<unknown>()).toEqual(now)
  })

  test('are dropped with the rows', async () => {
    await keepOutbox([put('w1')])
    await dropFromDevice()
    expect(await readOutbox()).toEqual([])
  })

  test('an unreadable database is told from an empty outbox', async () => {
    await keepOutbox([put('w1')])
    device.state.refuse = 'open'
    expect(await readOutbox()).toBeNull()
  })
})
