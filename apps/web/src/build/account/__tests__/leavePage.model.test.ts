import { afterEach, beforeEach, expect, jest, spyOn, test } from 'bun:test'
import { leavePage } from '../leavePage.model'

const shown = (persisted: boolean) =>
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }))
const assign = spyOn(window.location, 'assign')
const reload = spyOn(window.location, 'reload')
const stop = jest.fn()
const { stop: realStop } = window

beforeEach(() => {
  jest.useFakeTimers()
  assign.mockImplementation(() => undefined)
  reload.mockImplementation(() => undefined)
  window.stop = stop
})

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  jest.useRealTimers()
  for (const spy of [assign, reload, stop]) spy.mockReset()
  assign.mockRestore()
  reload.mockRestore()
  window.stop = realStop
  document.body.inert = false
})

test('Back to the page left, however late, loads it afresh', () => {
  // Pages other files' sign-outs left still listen in this process: theirs are counted out.
  shown(true)
  const others = reload.mock.calls.length
  reload.mockClear()
  const stillHere = jest.fn()
  leavePage('/build/', false, stillHere)
  expect(assign).toHaveBeenCalledWith('/build/')
  expect(document.body.inert).toBe(true)
  shown(false)
  expect(reload).not.toHaveBeenCalled()

  window.dispatchEvent(new Event('pagehide'))
  shown(true)
  jest.advanceTimersByTime(60_000)
  expect(reload).toHaveBeenCalledTimes(others + 1)
  expect(stop).not.toHaveBeenCalled()
  expect(stillHere).not.toHaveBeenCalled()
})

test('the next page never coming, this one is let go of and says so', () => {
  const stillHere = jest.fn()
  leavePage('/build/', false, stillHere)
  jest.advanceTimersByTime(10_000)
  expect(stop).toHaveBeenCalledTimes(1)
  expect(document.body.inert).toBe(false)
  expect(stillHere).toHaveBeenCalledTimes(1)
})
