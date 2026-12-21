import type { SeatHandle, SeatView } from '../useSeat'
import { DEFAULT_SEAT } from '../useSeat'

/** One write a component sent to the seat, by name and arguments. */
export type SeatCall = { write: keyof Omit<SeatHandle, 'seat'>; args: unknown[] }

/**
 * A seat handle for component tests: it reads `seat` and records every write
 * instead of sending it. The hook's own wiring is `useSeat.connected.test.tsx`.
 */
export function fakeSeat(seat: Partial<SeatView> = {}): { handle: SeatHandle; calls: SeatCall[] } {
  const calls: SeatCall[] = []
  const record =
    (write: SeatCall['write']) =>
    (...args: unknown[]) => {
      calls.push({ write, args })
    }
  return {
    calls,
    handle: {
      seat: { ...DEFAULT_SEAT, ...seat },
      board: record('board'),
      assignAndBoard: record('assignAndBoard'),
      dismount: record('dismount'),
      eject: record('eject'),
      setRange: record('setRange'),
      toggleEffect: record('toggleEffect'),
      setResolving: record('setResolving'),
      clearResolving: record('clearResolving')
    }
  }
}
