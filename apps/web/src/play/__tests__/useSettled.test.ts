import { expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { useSettled } from '../useSettled'

test('it settles for one thing, and waits anew for the next', async () => {
  const { result, rerender } = renderHook(
    ({ ready, about }: { ready: boolean; about: string }) => useSettled(ready, about, 20),
    { initialProps: { ready: true, about: 'none held' } }
  )
  expect(result.current).toBe(true)
  rerender({ ready: false, about: 'none held' })
  expect(result.current).toBe(true)
  rerender({ ready: false, about: 'held' })
  expect(result.current).toBe(false)
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 40))
  })
  expect(result.current).toBe(true)
})
