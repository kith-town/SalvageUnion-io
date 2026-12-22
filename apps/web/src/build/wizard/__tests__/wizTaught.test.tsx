import { afterEach, describe, expect, test } from 'bun:test'
import { renderHook } from '@testing-library/react'
import { clearAccountHint, WIZ_TAUGHT_KEY } from '../../../lib/accountHint'
import { useWizTaught } from '../wizTaught.model'

afterEach(() => localStorage.removeItem(WIZ_TAUGHT_KEY))

describe('useWizTaught', () => {
  test('a browser that saw a finished build answers before the units load, until sign-out', () => {
    expect(renderHook(() => useWizTaught()).result.current).toBe(false)
    localStorage.setItem(WIZ_TAUGHT_KEY, '1')
    expect(renderHook(() => useWizTaught()).result.current).toBe(true)
    clearAccountHint(localStorage)
    expect(renderHook(() => useWizTaught()).result.current).toBe(false)
  })
})
