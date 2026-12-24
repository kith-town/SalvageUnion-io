import { expect, test } from 'bun:test'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider
} from '@tanstack/react-router'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useHashPart } from '../useHashPart'

const PARTS = ['shelf-pilots', 'shelf-mechs'] as const

/** The hook on a page at `at`, and a way to move the address as a link does. */
function openAt(at: string) {
  const history = createMemoryHistory({ initialEntries: [at] })
  const router = createRouter({ routeTree: createRootRoute(), history })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <RouterContextProvider router={router}>{children}</RouterContextProvider>
  )
  const { result } = renderHook(() => useHashPart(PARTS), { wrapper })
  return { result, go: (to: string) => act(() => history.push(to)) }
}

test('opens the part the address names, else the first', () => {
  const { result, go } = openAt('/')
  expect(result.current).toBe('shelf-pilots')
  go('/#shelf-mechs')
  expect(result.current).toBe('shelf-mechs')
  // The skip link's anchor is no part.
  go('/#main-content')
  expect(result.current).toBe('shelf-mechs')
  go('/')
  expect(result.current).toBe('shelf-pilots')
})

test('keeps its part while the next page loads', () => {
  const { result, go } = openAt('/#shelf-mechs')
  go('/mechs/m1')
  expect(result.current).toBe('shelf-mechs')
})
