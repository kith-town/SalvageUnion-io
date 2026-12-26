import { describe, expect, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { createStore } from '../createStore'

describe('createStore', () => {
  test('a reader re-renders only when what it selects changes', () => {
    const useStore = createStore({ credit: null as string | null, editing: false })
    let renders = 0
    const { result } = renderHook(() => {
      renders += 1
      return useStore(state => state.editing)
    })
    expect(result.current).toBe(false)
    act(() => useStore.setState({ credit: 'Art by somebody' }))
    expect(renders).toBe(1)
    act(() => useStore.setState(state => ({ editing: !state.editing })))
    expect(result.current).toBe(true)
    expect(useStore.getState()).toEqual({ credit: 'Art by somebody', editing: true })
  })
})
