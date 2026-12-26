import { useCallback, useSyncExternalStore } from 'react'

/** A store hook: read through a selector in React, and `getState` / `setState` outside it. */
export type StoreHook<T> = {
  (): T
  <R>(select: (state: T) => R): R
  getState: () => T
  setState: (next: Partial<T> | ((state: T) => Partial<T>)) => void
}

/**
 * One value shared across the tree, for what a sibling reads that props cannot
 * reach (a page's footer credit, the sheet's Read | Edit). A component re-renders
 * only when what its selector returns changes. The replica holds the player's
 * units (`replica/units.ts`); this is for the screen's own state.
 */
export function createStore<T extends object>(initial: T): StoreHook<T> {
  let state = initial
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  function useStore(): T
  function useStore<R>(select: (state: T) => R): R
  // biome-ignore lint/correctness/noComponentHookFactories: a store is made once per module, never inside a render
  function useStore<R>(select?: (state: T) => R): R | T {
    const read = useCallback(() => (select ? select(state) : state), [select])
    return useSyncExternalStore(subscribe, read, read)
  }
  return Object.assign(useStore, {
    getState: () => state,
    setState: (next: Partial<T> | ((state: T) => Partial<T>)) => {
      state = { ...state, ...(typeof next === 'function' ? next(state) : next) }
      for (const listener of listeners) listener()
    }
  })
}
