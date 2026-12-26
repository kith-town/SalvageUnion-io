/**
 * A pattern's delete, held while its notice shows (r6 E3): the shelf drops it
 * at once and the notice carries Undo, but nothing is written until the notice
 * goes (it closes, times out, or the page is left). Undo before then simply
 * keeps it, so its shared links never stopped working. Several held at once
 * (a bulk delete) share one notice and one Undo.
 */
import { toast } from '../../components/index'
import { failureMessage } from '../../lib/connection/useServerAction'
import { createStore } from '../../lib/createStore'
import { buildShelvesCopy } from '../../messages/build-shelves'

type Held = { held: ReadonlySet<string> }

/** The ids whose delete is held: the shelf leaves them out. */
export const useHeldDeletes = createStore<Held>({ held: new Set() })

const setHeld = (ids: readonly string[], on: boolean) =>
  useHeldDeletes.setState(({ held }) => {
    const next = new Set(held)
    for (const id of ids) {
      if (on) next.add(id)
      else next.delete(id)
    }
    return { held: next }
  })

type HeldDelete = { write: () => Promise<void>; drop: () => void }

/** Every delete held, until it lands or is refused: leaving the page writes them. */
const pending = new Map<string, HeldDelete>()

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    for (const { write } of pending.values()) void write()
  })
}

/** Refused when last asked for by `writeHeldDeletes`. */
const refused = new Set<string>()

/** How many deletes have not landed: held, on their way, or refused as signing out sent them. */
export const deletesWaiting = (): number => pending.size + refused.size

/** Writes every delete still held, whose Undo goes with its notice: signing out is about to end the session. */
export async function writeHeldDeletes(): Promise<void> {
  refused.clear()
  await Promise.all([...pending.values()].map(({ write }) => write()))
}

/** Lets go of every delete held, unwritten, with its notice: the account is gone. */
export function dropHeldDeletes(): void {
  refused.clear()
  for (const { drop } of [...pending.values()]) drop()
}

/**
 * Hold the delete of `ids`, saying `message` with Undo; `commit` writes one
 * delete once the notice has gone. `failed` names what could not be deleted.
 */
export function holdDelete(
  ids: readonly string[],
  message: string,
  commit: (id: string) => Promise<void>,
  failed: (id: string) => string
): void {
  setHeld(ids, true)
  /** Set once it is decided: being written, undone, or let go. */
  let settled: Promise<void> | undefined
  const commitAll = async () => {
    for (const id of ids) {
      try {
        await commit(id)
      } catch (err) {
        refused.add(id)
        toast.error(failureMessage(err, failed(id)))
      } finally {
        pending.delete(id)
        setHeld([id], false)
      }
    }
  }
  const write = () => {
    if (settled !== undefined) return settled
    settled = commitAll()
    // Too late for Undo, where something other than the notice's end wrote it.
    toast.dismiss(notice)
    return settled
  }
  const letGo = () => {
    settled ??= Promise.resolve()
    for (const id of ids) pending.delete(id)
    setHeld(ids, false)
  }
  const drop = () => {
    letGo()
    toast.dismiss(notice)
  }
  for (const id of ids) pending.set(id, { write, drop })
  const notice = toast.success(message, {
    action: { label: buildShelvesCopy('undo'), onClick: letGo },
    onDismiss: () => void write(),
    onAutoClose: () => void write()
  })
}
