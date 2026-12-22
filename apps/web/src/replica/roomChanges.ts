/**
 * A count of what the rooms said changed, for the Games reads to fetch again
 * by (`roomCalls.ts`): a room socket's message (`roomSocket.ts`) and this
 * tab's own Games write each add one. Several in a row are one change, told
 * once the burst is over.
 */

let count = 0
let pending: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

/** How long a burst of messages is waited out before the reads go again. */
const SETTLE_MS = 100

/**
 * Whether what a room said can change an answer of the Games reads
 * (`roomCalls.ts`): who is in a Game, what it holds and what that is called. A
 * sheet's own change, the vitals and lines that follow it, and who is here
 * cannot, and they are most of what a table in play says. A unit's first change
 * can: a template's Campaign counts those nobody has touched. So can a record
 * sent to say that something no socket carries, the plan, is another now.
 */
export function changesGames(
  said:
    | { type?: unknown; reread?: unknown; op?: { seq?: number | null; patch?: object } }
    | undefined
): boolean {
  if (said?.type === 'presence') return false
  if (said?.type === 'record') return said.reread === true
  if (said?.type !== 'applied') return true
  return 'name' in (said.op?.patch ?? {}) || said.op?.seq === 1
}

/** Something in a room changed: every Games read fetches again, shortly. */
export function noteRoomChange(): void {
  if (pending !== undefined) return
  pending = setTimeout(() => {
    pending = undefined
    count += 1
    for (const listener of listeners) listener()
  }, SETTLE_MS)
}

export function subscribeRoomChanges(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function roomChangeCount(): number {
  return count
}
