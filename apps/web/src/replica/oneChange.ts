/**
 * Several rows from the rooms as one change. Each store the sockets write
 * (`replica.ts`, `tableState.ts`, `sharedByLink.ts`) tells its readers
 * through here, so a burst of messages folded `inOneChange` is one render.
 * Told after each, React takes more than 50 in a row for an endless loop
 * and takes the page down (its error #185).
 */

import { captureException } from '../lib/observability'

let folding = false
/** What is owed once the burst is folded: each store's telling, once. */
const owed = new Set<() => void>()

/** Tell a store's readers now, or once when the burst being folded is over. */
export function tell(readers: () => void): void {
  if (folding) owed.add(readers)
  else readers()
}

/** Run `work`, telling no reader until it is done. */
export function inOneChange(work: () => void): void {
  if (folding) {
    work()
    return
  }
  folding = true
  try {
    work()
  } finally {
    folding = false
    const due = [...owed]
    owed.clear()
    for (const readers of due) readers()
  }
}

/** Call each listener; one that throws is reported, and the rest still hear. */
export function callEach<Args extends unknown[]>(
  listeners: Iterable<(...args: Args) => void>,
  ...args: Args
): void {
  for (const listener of [...listeners]) {
    try {
      listener(...args)
    } catch (error) {
      captureException(error)
    }
  }
}
