/**
 * The replica on the device: every held row, in IndexedDB, so a reload with
 * no network shows what the last load held (it replaces ADR-058's device
 * copy, which saved the last two answers whole).
 *
 * One database, stamped with the account whose session is on the device; a
 * copy stamped for another account is dropped unread. Each batch of changes
 * (`onChanges`) is written in order, one transaction per batch. Where
 * IndexedDB is missing or refuses (a private window, a test runner) nothing is
 * kept and a reload offline starts empty.
 */

import { storedSessionAccount } from '../lib/auth/storedSession'
import { localStore } from '../lib/safeLocalStorage'
import type { Change, Scope, Table } from './replica'
import { onChanges, restore } from './replica'

/** One row as kept on the device. */
export type KeptRow = {
  table: Table
  id: string
  row: { id: string }
  version: number | undefined
  headSeq: number | undefined
  owner?: string | null
  scopes: Scope[]
}

/** Where the rows live: IndexedDB in a browser, a fake in a unit test. */
export type ReplicaStorage = {
  account: () => Promise<string | null>
  rows: () => Promise<KeptRow[]>
  write: (account: string, puts: readonly KeptRow[], drops: readonly string[]) => Promise<void>
  /** Drops every row and the stamp; with `keepWaiting`, the outbox's waiting ops stay. */
  drop: (keepWaiting?: boolean) => Promise<void>
}

const DB = 'su-replica'
const ROWS = 'rows'
const META = 'meta'

function keyOf(table: Table, id: string): string {
  return `${table}:${id}`
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ROWS)
      request.result.createObjectStore(META)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** One transaction over both stores, closed when it settles. */
async function withDb<T>(
  mode: IDBTransactionMode,
  run: (rows: IDBObjectStore, meta: IDBObjectStore) => IDBRequest<T> | undefined
): Promise<T | undefined> {
  const db = await openDb()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction([ROWS, META], mode)
      const request = run(tx.objectStore(ROWS), tx.objectStore(META))
      tx.oncomplete = () => resolve(request?.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

const hasIdb = (): boolean => typeof indexedDB !== 'undefined'

const indexedDbStorage: ReplicaStorage = {
  async account() {
    if (!hasIdb()) return null
    const account = await withDb<string | undefined>('readonly', (_, meta) => meta.get('account'))
    return account ?? null
  },
  async rows() {
    if (!hasIdb()) return []
    return (await withDb<KeptRow[]>('readonly', rows => rows.getAll())) ?? []
  },
  async write(account, puts, drops) {
    if (!hasIdb()) return
    await withDb('readwrite', (rows, meta) => {
      meta.put(account, 'account')
      for (const p of puts) rows.put(p, keyOf(p.table, p.id))
      for (const key of drops) rows.delete(key)
      return undefined
    })
  },
  async drop(keepWaiting = false) {
    if (!hasIdb()) return
    await withDb('readwrite', (rows, meta) => {
      rows.clear()
      if (keepWaiting) meta.delete('account')
      else meta.clear()
      return undefined
    })
  }
}

let storage: ReplicaStorage = indexedDbStorage

/**
 * A unit test's own storage; `null` puts the browser's back.
 * @testOnly
 */
export function setReplicaStorage(next: ReplicaStorage | null): void {
  storage = next ?? indexedDbStorage
}

/**
 * The account whose session is on this device (`lib/auth/storedSession.ts`):
 * it names whose rows to read, never a credential. `null` when there is none.
 */
export function sessionAccount(
  store: Pick<Storage, 'getItem'> | null = localStore()
): string | null {
  return storedSessionAccount(store)
}

/**
 * Writes run one after another, so an older batch never lands after a newer
 * one. A failed write costs only the device's copy, never what is on screen.
 */
let queue: Promise<void> = Promise.resolve()
function enqueue(task: () => Promise<void>): Promise<void> {
  queue = queue.then(task).catch(() => undefined)
  return queue
}

function kept(changes: readonly Change[]): { puts: KeptRow[]; drops: string[] } {
  const last = new Map<string, Change>()
  for (const c of changes) last.set(keyOf(c.table, c.id), c)
  const puts: KeptRow[] = []
  const drops: string[] = []
  for (const [key, c] of last) {
    if (c.kind === 'drop') drops.push(key)
    else
      puts.push({
        table: c.table,
        id: c.id,
        row: c.held.row,
        version: c.held.version,
        headSeq: c.held.headSeq,
        owner: c.held.owner,
        scopes: [...c.held.scopes]
      })
  }
  return { puts, drops }
}

let stopKeeping: (() => void) | null = null

/**
 * Keep `account`'s rows on the device: read back what the last load kept
 * (unless a served answer got there first, `restore`), then write each change
 * as it happens. Resolves once the read is done. A copy kept for another
 * account is dropped unread.
 */
export async function keepOnDevice(account: string): Promise<void> {
  stopKeeping?.()
  stopKeeping = onChanges(changes => {
    const { puts, drops } = kept(changes)
    void enqueue(() => storage.write(account, puts, drops))
  })
  try {
    const owner = await storage.account()
    if (owner !== null && owner !== account) {
      await enqueue(() => storage.drop())
      return
    }
    restore(await storage.rows())
  } catch {
    // Unreadable: start from the server's answer alone.
  }
}

/**
 * The session ended: stop keeping, and drop what was kept. A session that
 * lapsed (not signed out on purpose) keeps the outbox's waiting ops
 * (`keepWaiting`): they are the player's edits made offline, sent once the
 * same account signs in again (`readOutbox`), and dropped unread for another.
 * Rejects when the device would not drop it.
 */
export function dropFromDevice({ keepWaiting = false } = {}): Promise<void> {
  stopKeeping?.()
  stopKeeping = null
  const dropped = queue.then(() => storage.drop(keepWaiting))
  queue = dropped.catch(() => undefined)
  return dropped
}

// ── The outbox's waiting ops (`outbox.ts`), beside the rows ──────────────

/** Each op is a record of its own, so one tab's writes never erase another's. */
const OUTBOX = 'outbox:'

type KeptOp = { account: string; id: string; made: number; write: unknown }

/** Before each op had a record, one key held them all; read once, then kept the new way. */
const OLD_OUTBOX = 'outbox'
type OldOutbox = { account: string; writes: { op: { id: string } }[] }

const isKept = (value: unknown): value is KeptOp =>
  typeof value === 'object' && value !== null && 'made' in value
const isOld = (value: unknown): value is OldOutbox =>
  typeof value === 'object' && value !== null && 'writes' in value

/**
 * The outbox's ops kept for the account whose session is on the device, any
 * tab's, oldest first; empty for any other account, null where the device
 * cannot say.
 */
export async function readOutbox<W>(): Promise<W[] | null> {
  const account = sessionAccount()
  if (account === null || !hasIdb()) return null
  try {
    const all = (await withDb<unknown[]>('readonly', (_, meta) => meta.getAll())) ?? []
    const kept = all.filter(isKept).filter(op => op.account === account)
    const old = all.filter(isOld).find(each => each.account === account)
    if (old !== undefined) {
      const puts = old.writes.map((write, made) => ({
        id: write.op.id,
        made,
        write: { ...write, made }
      }))
      await enqueue(() => writeOutbox(account, puts, [], true))
      kept.push(...puts.map(put => ({ account, ...put })))
    }
    return kept.sort((a, b) => a.made - b.made).map(op => op.write as W)
  } catch {
    return null
  }
}

/** An op to keep, with when it was made: the order they go up in. */
export type OutboxPut = { id: string; made: number; write: unknown }

async function writeOutbox(
  account: string,
  puts: readonly OutboxPut[],
  drops: readonly string[],
  dropOld = false
): Promise<void> {
  await withDb('readwrite', (_, meta) => {
    for (const put of puts) meta.put({ account, ...put } satisfies KeptOp, `${OUTBOX}${put.id}`)
    for (const id of drops) meta.delete(`${OUTBOX}${id}`)
    if (dropOld) meta.delete(OLD_OUTBOX)
    return undefined
  })
}

/**
 * Keep and drop the outbox's ops, in one transaction, for the account whose
 * session is on the device; they are dropped with the rows. Answers whether
 * the device did: not where IndexedDB is missing or refuses (a private
 * window), so the page can ask before it is left (`unsaved.ts`).
 */
export async function keepOutbox(
  puts: readonly OutboxPut[],
  drops: readonly string[] = []
): Promise<boolean> {
  const account = sessionAccount()
  if (account === null || !hasIdb()) return false
  let stored = false
  await enqueue(async () => {
    await writeOutbox(account, puts, drops)
    stored = true
  })
  return stored
}

/**
 * A unit test's reset.
 * @testOnly
 */
export function resetPersist(): void {
  stopKeeping?.()
  stopKeeping = null
  queue = Promise.resolve()
}
