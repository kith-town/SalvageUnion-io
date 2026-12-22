/**
 * The test runner has no IndexedDB, so this is the least of one `persist.ts`
 * uses: a versioned open, two stores, one transaction at a time, each value
 * copied in and out.
 */

type Refusal = 'open' | 'transaction' | null

/** An in-memory IndexedDB: what each store holds outlives every open and close. */
export function fakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>()
  const state = { refuse: null as Refusal, opens: 0, closes: 0 }
  const settled = <T>(result: T) => ({ result }) as IDBRequest<T>
  const indexedDB = {
    open() {
      const request = {
        result: undefined as unknown,
        error: new Error('refused'),
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null
      }
      queueMicrotask(() => {
        if (state.refuse === 'open') return request.onerror?.()
        state.opens += 1
        const fresh = stores.size === 0
        request.result = {
          createObjectStore: (name: string) => stores.set(name, new Map()),
          close: () => {
            state.closes += 1
          },
          transaction(names: string[]) {
            const tx = {
              error: new Error('aborted'),
              oncomplete: null as (() => void) | null,
              onerror: null as (() => void) | null,
              onabort: null as (() => void) | null,
              objectStore(name: string) {
                if (!names.includes(name)) throw new Error(`store ${name} is not in scope`)
                const held = stores.get(name) as Map<string, unknown>
                return {
                  get: (key: string) => settled(structuredClone(held.get(key))),
                  getAll: () => settled([...held.values()].map(each => structuredClone(each))),
                  put: (value: unknown, key: string) =>
                    settled(held.set(key, structuredClone(value)) && key),
                  delete: (key: string) => settled(held.delete(key)),
                  clear: () => settled(held.clear())
                }
              }
            }
            queueMicrotask(() =>
              state.refuse === 'transaction' ? tx.onabort?.() : tx.oncomplete?.()
            )
            return tx
          }
        }
        if (fresh) request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    }
  }
  return { indexedDB, stores, state }
}
