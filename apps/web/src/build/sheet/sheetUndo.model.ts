/**
 * A sheet's Undo (r4 E2, E3): the Change Log's button, Ctrl+Z and the ⋯
 * menu's "Undo last change" all take ONE change back on the sheet as it is
 * now (`reverseChange`), in a write that names the change (`sheetUndo`), so
 * the log marks it taken back and the next press steps one change further.
 *
 * Ctrl+Z and "Undo last change" reach only the changes made in this tab
 * (`madeInThisTab`, r5 C2): another tab's change is that tab's to take back,
 * or the Change Log's. What this tab undid, Ctrl+Shift+Z or Ctrl+Y (and the
 * undo's own Redo) puts back, newest first, until the sheet's next change;
 * meanwhile the ⋯ menu offers it too, by name ("Redo: add Armour Plating",
 * r7 G8), so Redo never lives only in a toast that fades.
 *
 * A toast's Undo is a step of the same history (r8 E1, `lib/sheetHistory`):
 * the open sheet takes back the change the toast reports (`changeForMarks`),
 * so the menu's Undo goes on from there and its Redo puts the change back.
 */

import type { SheetKind } from 'game-domain/entityKinds'
import { sameValue } from 'game-domain/itemCopies'
import type { Mech } from 'game-domain/schemas/mech'
import { useEffect, useRef, useState } from 'react'
import { toast } from '../../components/index'
import { mountMadeAgain, mountTakenBack } from '../../lib/cargo/mountsBack'
import { runWrite } from '../../lib/runWrite'
import type { HistoryMark } from '../../lib/sheetHistory'
import { holdHistory } from '../../lib/sheetHistory'
import { inUnitTurns } from '../../lib/writeInTurn'
import { buildSheetCopy } from '../../messages/build-sheet'
import { libCargoCopy } from '../../messages/lib-cargo'
import { madeAnyInThisTab, madeInThisTab, stoodBack } from '../../replica/madeHere'
import { allSent, onOutboxFlushed, onRefusedEdits, refusedEdits } from '../../replica/outbox'
import { sheetRedo, sheetUndo } from '../../replica/provenance'
import { onRoomOpen, roomOrStandIn as roomOf } from '../../replica/roomSocket'
import { WritesBlockedOffline } from '../../replica/sync'
import type { TransferPart, UnitsState } from '../../replica/units'
import { transferPartsOf } from '../../replica/units'
import { unitsSettled } from '../../replica/unitTurns'
import {
  onUnitWrite,
  onUnitWriteRefused,
  onUnitWritesSettled,
  writesSettled,
  writesUnder
} from '../../replica/unitWatch'
import type { EntityLogRow } from '../../rooms/ops'
import type { LogChange, LogDefaults, Reversal } from './changeLog.model'
import {
  changeWhat,
  lastUndoable,
  logChanges,
  reversal,
  reverseChange,
  reversible
} from './changeLog.model'
import { MERGED } from './changeStory.model'
import {
  lotsAsTheyAre,
  lotsMovedOn,
  lotsUnfitted,
  mountedIsGone,
  partsPutOn
} from './partsTakenBack.model'
import { sheetKey, typing } from './sheetKey.model'
import { undoToast } from './undoToast.model'

type SheetUndoInput = {
  kind: SheetKind
  id: string
  /** The room the unit's log is in: its Game's, or the account's (null). */
  gameId: string | null
  storeState: UnitsState
  defaults: LogDefaults
  /** No write could land (offline crawler, a read-only rendering): no Undo. */
  blocked: boolean
}

/** The change this tab's Undo takes back next: the newest it made that still stands. */
export const lastUndoableHere = (
  changes: readonly LogChange[],
  taken: ReadonlySet<string> = new Set()
): LogChange | undefined =>
  lastUndoable(changes.filter(each => !taken.has(each.id) && madeInThisTab(each.id)))

/** What Undo offers from a refused write until the log has named a change. */
const UNSAVED = 'unsaved'

/** How long a press of Undo waits for the sheet's writes to be answered. */
const UNDO_WAIT_MS = 5_000

/** Whether every edit of the unit is in its room, waiting a little for those on their way. */
const roomHasAll = (id: string): Promise<boolean> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<boolean>(resolve => {
    timer = setTimeout(() => resolve(false), UNDO_WAIT_MS)
  })
  const all = writesSettled(id).then(() => allSent(id))
  return Promise.race([all, late]).finally(() => clearTimeout(timer))
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * The change a toast reports (r8 E1): the newest this tab made that still
 * stands and touched one of the toast's fields, when it left there what the
 * toast says it did. Undefined when the newest such change is another (the
 * log has not caught up, or the toast is older than it): the toast then
 * writes its own value back.
 */
export function changeForMarks(
  changes: readonly LogChange[],
  marks: readonly HistoryMark[],
  taken: ReadonlySet<string> = new Set(),
  defaults: LogDefaults = {}
): LogChange | undefined {
  const fields = new Set(marks.map(mark => mark.field))
  const newest = changes.find(
    each =>
      !taken.has(each.id) &&
      madeInThisTab(each.id) &&
      reversible(each) &&
      each.fields.some(one => fields.has(one.field))
  )
  if (newest === undefined) return undefined
  const matches = marks.every(mark => {
    const one = newest.fields.find(each => each.field === mark.field)
    if (one === undefined) return true
    return (
      same(one.after, mark.to) ||
      ((one.after === undefined || one.after === null) && same(defaults[mark.field], mark.to))
    )
  })
  return matches ? newest : undefined
}

/**
 * A change this tab undid: the change, its words, and the fields it put back,
 * with each other unit's half where the change was one transfer (`others`, r7 D6).
 */
type Undone = {
  change: LogChange
  did: Reversal
  prior: Record<string, unknown>
  others: { part: TransferPart; prior: Record<string, unknown> }[]
  /** The fields it moved on every unit, as the undo left them: Redo writes only over those. */
  left: { type: TransferPart['type']; id: string; fields: Record<string, unknown> }[]
  /** The parts it took back off a Mech. */
  off: { mechId: string; slug: string; copy: number }[]
}

/** A field as the store keeps it: absent and empty read alike, and nothing in it is undefined. */
const asKept = (value: unknown): unknown => {
  const kept = JSON.parse(JSON.stringify(value) ?? 'null') as unknown
  return kept !== null && typeof kept === 'object' && Object.keys(kept).length === 0 ? null : kept
}

/** The changes a line of the log is: several where it merged them. */
const partsOf = (change: LogChange) => change.id.split(MERGED)

/** The fields of `now` a patch is about to move: what its Redo puts back. */
const priorOf = (back: Record<string, unknown>, now: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(back).map(field => [field, now[field]]))

export function useSheetUndo({ kind, id, gameId, storeState, defaults, blocked }: SheetUndoInput) {
  // Changes this sheet has taken back whose write the log may not show yet:
  // two quick presses step back twice, never the same change twice.
  const taken = useRef(new Set<string>())
  // Those whose write is out or stands: a second press on one (a double click
  // on the log's own button) is nothing, where a move refused may be asked again.
  const undoing = useRef(new Set<string>())
  const busy = useRef(false)
  // What the next Undo takes back, in words, once asked (`look`): the ⋯ menu names it (r6 E15).
  const [next, setNext] = useState<string | undefined>(undefined)
  // That change, by its id: taken back elsewhere, a press takes back none before it.
  const offered = useRef<string | undefined>(undefined)
  // What Redo puts back, newest last; the sheet's next change (not ours) clears it.
  const redos = useRef<Undone[]>([])
  // What the next Redo puts back, in words where the log has them; null with none (r7 G8).
  const [redoNext, setRedoNext] = useState<{ what: string | undefined } | null>(null)
  // Undos that may not have landed: the log says whether each landed (`look`).
  const unsure = useRef(new Set<Undone>())
  // Those whose parts are counted as off their Mech (`mountsBack`): one that did not land is put right.
  const counted = useRef(new Set<Undone>())
  const setRedos = (list: Undone[]): void => {
    redos.current = list
    const top = list.at(-1)
    setRedoNext(top ? { what: changeWhat(top.change) } : null)
  }
  // Whether this tab has a change here to take back, as far as it knows (the floating Undo).
  const [standing, setStanding] = useState(false)
  const ours = useRef(false)
  // The sheet was left: a press still waiting is dropped.
  const left = useRef(false)
  // Counts this sheet's writes, and those refused, so an answer the log gave before one is not
  // taken for how things stand after it (`look`).
  const writes = useRef(0)
  // As the latest render has them: `look` is called from older effects, and a press waits past renders.
  const stands = useRef(defaults)
  stands.current = defaults
  // Whether the next answer may take the floating Undo away: owed after a write,
  // a refusal or a move, any of which may leave no change to take back.
  const owed = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `setRedos` writes a ref and a state setter
  useEffect(() => {
    left.current = false
    writes.current += 1
    owed.current = false
    setStanding(false)
    const stop = onUnitWrite(written => {
      if (written !== id) return
      writes.current += 1
      setStanding(true)
      setNext(undefined)
      offered.current = undefined
      if (!ours.current && redos.current.length > 0) setRedos([])
    })
    return () => {
      left.current = true
      stop()
    }
  }, [id])

  /** An undo landed (`off`: its parts are off their Mech), or was itself undone or refused; once each way. */
  const countOff = (undone: Undone, off: boolean): void => {
    if (counted.current.has(undone) === off) return
    if (off) counted.current.add(undone)
    else counted.current.delete(undone)
    for (const { mechId, slug, copy } of undone.off)
      (off ? mountTakenBack : mountMadeAgain)(mechId, slug, copy)
    stoodBack(idsOf(undone.change).join(MERGED).split(MERGED), off)
  }

  /** `write` as this history's own, which leaves what Redo puts back standing. */
  const asOurs = <T>(write: () => T): T => {
    ours.current = true
    try {
      return write()
    } finally {
      ours.current = false
    }
  }

  /**
   * One write of this sheet's fields, or, where the change was a transfer
   * (a craft's item and the Scrap it spent, r7 D6), one transfer of every
   * half, its source naming each half's change so every log marks it.
   */
  const writeAll = (
    patch: Record<string, unknown>,
    halves: Undone['others'],
    meta: (changeId: string) => Parameters<UnitsState['update']>[3],
    changeId: string
  ): Promise<unknown> => {
    if (halves.length === 0) return asOurs(() => storeState.update(kind, id, patch, meta(changeId)))
    const ids = [changeId, ...halves.map(({ part }) => part.opId)].join(MERGED)
    const updates = [
      { type: kind, id, patch },
      ...halves.map(half => ({ type: half.part.type, id: half.part.id, patch: half.prior }))
    ] as Parameters<UnitsState['transfer']>[0]['updates']
    return asOurs(() => storeState.transfer({ updates }, meta(ids)))
  }

  /** Every unit a change moved: this sheet's, and a transfer's others. */
  const unitsOf = (change: LogChange) => [{ type: kind, id }, ...transferPartsOf(change.id)]

  /** A change's own id, and a transfer's other halves'. */
  const idsOf = (change: LogChange) => [
    change.id,
    ...transferPartsOf(change.id).map(part => part.opId)
  ]

  const redo = (undone: Undone): void => {
    setRedos(redos.current.filter(each => each !== undone))
    const units = unitsOf(undone.change)
    runWrite(() =>
      inUnitTurns(units, async () => {
        await unitsSettled(units.map(unit => unit.id))
        // It writes whole fields: one moved since, here or by a crewmate, is not written over.
        const moved = undone.left.some(({ type, id: at, fields }) => {
          const now = storeState.get(type, at) as Record<string, unknown> | null
          // `updatedAt` moves with every write, the undo's own too.
          return Object.entries(fields).some(
            ([field, left]) =>
              field !== 'updatedAt' && !sameValue(asKept(now?.[field]), asKept(left))
          )
        })
        if (moved) return void toast(buildSheetCopy('redoTooLate'), { id: `undo-none:${id}` })
        for (const each of idsOf(undone.change)) {
          taken.current.delete(each)
          undoing.current.delete(each)
        }
        const done = writeAll(undone.prior, undone.others, sheetRedo, undone.change.id)
        undoToast(buildSheetCopy('changeRedone'), () => void reverse(undone.change, undone.did), id)
        await done
        countOff(undone, false)
      })
    )
  }

  /**
   * The change taken back once the writes out on its units have landed: it
   * writes whole fields. Claimed as it is pressed, not when its turn comes, so
   * a press meanwhile neither takes it back again nor picks it.
   */
  const reverse = async (change: LogChange, did: Reversal): Promise<boolean> => {
    const ids = idsOf(change)
    if (ids.some(each => undoing.current.has(each))) return false
    // One tried before says no more of it than this one will.
    for (const each of [...unsure.current])
      if (partsOf(each.change).some(made => partsOf(change).includes(made)))
        unsure.current.delete(each)
    for (const each of ids) {
      taken.current.add(each)
      undoing.current.add(each)
    }
    let stands = false
    try {
      const units = unitsOf(change)
      stands = await inUnitTurns(units, async () => {
        // An edit that takes no turn (an ability, a note) may be out too.
        await unitsSettled(units.map(unit => unit.id))
        return reverseNow(change, did)
      })
    } finally {
      if (!stands) {
        for (const each of ids) undoing.current.delete(each)
        // With nothing written, nothing else asks what the next Undo takes back.
        recheck()
      }
    }
    return stands
  }

  /** Whether the change was taken back: not one that could not be, nor a write refused. */
  const reverseNow = async (change: LogChange, did: Reversal): Promise<boolean> => {
    const now = storeState.get(kind, id) as Record<string, unknown> | null
    if (now === null) return false
    // A part's move whose other half this tab never made (a reload, another
    // screen), or whose unit is gone: one half alone would lose the part, or
    // make two of it.
    const parts = transferPartsOf(change.id)
    const alone =
      parts.length === 0 || parts.some(part => storeState.get(part.type, part.id) === null)
    if (change.halved && alone) {
      toast(buildSheetCopy('undoHalfAlone'), { id: `undo-none:${id}` })
      return false
    }
    const back = reverseChange(change, now)
    // A transfer's other halves come back with it: a craft's Scrap (r7 D6).
    const others = parts.flatMap(part => {
      const theirs = storeState.get(part.type, part.id) as Record<string, unknown> | null
      if (theirs === null) return []
      const undo = reverseChange({ ...part, ts: change.ts }, theirs)
      return [{ part, prior: priorOf(undo, theirs), undo, theirs }]
    })
    const halves = [
      { type: kind, id, fields: change.fields, ts: change.ts, now, patch: back },
      ...others.map(({ part, theirs, undo }) => ({
        ...part,
        ts: change.ts,
        now: theirs,
        patch: undo
      }))
    ]
    const fitted = halves.find(half => half.type === 'mech')
    // A part put on that a lot or Scrap goes back for, unlike one just added.
    const traded = halves.length > 1 || 'cargoLots' in back
    if (
      lotsMovedOn(halves) ||
      (fitted && traded && mountedIsGone(fitted, fitted.now)) ||
      (fitted && !lotsUnfitted(fitted, fitted.now as unknown as Mech, halves))
    ) {
      // The next press goes on to the change before it, never this one again.
      toast(libCargoCopy('partIsGone'), { id: `undo-none:${id}` })
      return false
    }
    if (others.length > 0) lotsAsTheyAre(halves)
    const prior = priorOf(back, now)
    const done = writeAll(
      back,
      others.map(({ part, undo }) => ({ part, prior: undo })),
      sheetUndo,
      change.id
    )
    runWrite(() => done)
    const off = fitted
      ? partsPutOn(fitted).map(({ slug, copy }) => ({ mechId: fitted.id, slug, copy }))
      : []
    const undone: Undone = {
      change,
      did,
      prior,
      others: others.map(({ part, prior: was }) => ({ part, prior: was })),
      left: halves.map(half => ({ type: half.type, id: half.id, fields: half.patch })),
      off
    }
    setRedos([...redos.current, undone])
    void done.then(recheck, err => {
      // Refused, the change still stands: neither taken back nor to be redone.
      // Unanswered, it may have landed, so its Redo stays until the log says.
      taken.current.delete(change.id)
      for (const { part } of others) taken.current.delete(part.opId)
      if (err instanceof WritesBlockedOffline && err.reason === 'unanswered')
        unsure.current.add(undone)
      else setRedos(redos.current.filter(each => each !== undone))
      recheck()
    })
    undoToast(did.done, () => redo(undone), id, { label: buildSheetCopy('redo') })
    return done.then(
      () => {
        countOff(undone, true)
        return true
      },
      () => false
    )
  }

  const redoLast = (): void => {
    if (blocked) return
    const undone = redos.current.at(-1)
    if (undone) redo(undone)
    else toast(buildSheetCopy('nothingToRedo'), { id: `undo-none:${id}` })
  }

  /**
   * An unsure undo whose change the log has standing did not land: no Redo. It
   * is asked of again, as it may be applied again; one past the log's end too.
   */
  const settleUnsure = (changes: readonly LogChange[]): void => {
    const missed: Undone[] = []
    for (const undone of [...unsure.current]) {
      const logged = changes.filter(({ id: made }) => partsOf(undone.change).includes(made))
      if (logged.length === 0) continue
      const stands = logged.some(({ state, reversed }) => state === 'applied' && !reversed)
      countOff(undone, !stands)
      if (stands) missed.push(undone)
      else unsure.current.delete(undone)
    }
    for (const each of missed.flatMap(({ change }) => idsOf(change))) {
      taken.current.delete(each)
      undoing.current.delete(each)
    }
    if (missed.length > 0) setRedos(redos.current.filter(each => !missed.includes(each)))
  }

  /**
   * Ask the log what the next Undo takes back. An answer raises the floating
   * Undo and, where one is `owed`, takes it away. None counts while a write is
   * under way, waits to go up or was started since: the log cannot have it yet.
   */
  const look = async (): Promise<void> => {
    const room = blocked ? null : roomOf(gameId)
    if (room === null) return
    const asked = writes.current
    try {
      if (!(await allSent(id))) return
      const rows = (await room.act('changeLog.forEntity', { entityId: id })) as EntityLogRow[]
      if (writes.current !== asked || writesUnder(id) > 0) return
      const changes = logChanges(rows, stands.current)
      settleUnsure(changes)
      const change = lastUndoableHere(changes, taken.current)
      setNext(change ? changeWhat(change) : undefined)
      offered.current = change?.id
      if (change || owed.current) setStanding(change !== undefined)
      owed.current = false
    } catch {
      setNext(undefined)
    }
  }
  const recheck = (): void => {
    owed.current = true
    void look()
  }
  // A sheet come back to in the same tab still has its changes to take back:
  // asked on arrival, and again as its room opens (a lost connection, back).
  const home = useRef({ id, gameId })
  // biome-ignore lint/correctness/useExhaustiveDependencies: `look` reads these three
  useEffect(() => {
    const moved = home.current.id === id && home.current.gameId !== gameId
    home.current = { id, gameId }
    if (moved) owed.current = true
    const ask = () => {
      if (owed.current || madeAnyInThisTab()) void look()
    }
    ask()
    const refused = new Set(refusedEdits().map(({ op }) => op.id))
    const stops = [
      onRoomOpen(ask),
      onUnitWriteRefused(unit => {
        if (unit !== id) return
        writes.current += 1
        offered.current = UNSAVED
        recheck()
      }),
      onRefusedEdits(() => {
        const fresh = refusedEdits().filter(({ op }) => op.unitId === id && !refused.has(op.id))
        if (fresh.length === 0) return
        for (const { op } of fresh) refused.add(op.id)
        // An undo may be among them, or folded into one: the log says which landed.
        for (const undone of [...redos.current, ...counted.current]) unsure.current.add(undone)
        writes.current += 1
        offered.current = UNSAVED
        recheck()
      }),
      onUnitWritesSettled(settled => {
        if (settled === id) recheck()
      }),
      onOutboxFlushed(() => {
        if (owed.current || madeAnyInThisTab()) recheck()
      })
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [id, gameId, blocked])

  // A toast's Undo on this sheet steps this history (r8 E1).
  const stepBack = async (marks: readonly HistoryMark[]): Promise<boolean> => {
    const room = blocked ? null : roomOf(gameId)
    if (room === null) return false
    const rows = (await room.act('changeLog.forEntity', { entityId: id })) as EntityLogRow[]
    const change = changeForMarks(
      logChanges(rows, stands.current),
      marks,
      taken.current,
      stands.current
    )
    if (!change) return false
    await reverse(change, reversal(change, stands.current))
    return true
  }

  /** Undo the last change (none but `only`, by its op): whether it was taken back; what stops it is said. */
  const undoLast = async (only?: string): Promise<boolean> => {
    if (blocked || busy.current) return false
    const say = (why: string) => {
      toast(why, { id: `undo-none:${id}` })
      return false
    }
    const room = roomOf(gameId)
    if (room === null) return say(buildSheetCopy('undoNeedsConnection'))
    busy.current = true
    try {
      // The log has a change once its write is answered.
      const asked = writes.current
      const meant = only ?? offered.current
      const all = await roomHasAll(id)
      if (left.current) return false
      if (!all) return say(buildSheetCopy('undoNeedsConnection'))
      const rows = (await room.act('changeLog.forEntity', { entityId: id })) as EntityLogRow[]
      if (left.current) return false
      // One made since the press is not the change it meant, nor one before a refused one.
      if (writes.current !== asked || meant === UNSAVED) {
        recheck()
        return say(buildSheetCopy('undoOvertaken'))
      }
      const changes = logChanges(rows, stands.current)
      const change = lastUndoableHere(changes, taken.current)
      if (!change) {
        setStanding(false)
        return say(buildSheetCopy('nothingToUndo'))
      }
      // Nor is one before the change it offers, which another screen took back or built on.
      if (meant && change.id !== meant && (only || !taken.current.has(meant))) {
        recheck()
        const back = changes.some(each => each.id === meant && each.reversed)
        if (back) stoodBack([meant], true)
        return say(back ? buildSheetCopy('undoElsewhere') : buildSheetCopy('undoOvertaken'))
      }
      return await reverse(change, reversal(change, stands.current))
    } catch {
      return !left.current && say(buildSheetCopy('undoNeedsConnection'))
    } finally {
      busy.current = false
    }
  }

  // Ctrl+Z (Cmd+Z), Ctrl+Shift+Z and Ctrl+Y anywhere on the sheet but in a
  // text field, which keeps its own.
  const latest = useRef({ undoLast, redoLast, stepBack })
  latest.current = { undoLast, redoLast, stepBack }
  useEffect(() => {
    if (blocked) return undefined
    return holdHistory(id, marks => latest.current.stepBack(marks))
  }, [blocked, id])
  useEffect(() => {
    if (blocked) return undefined
    const onKey = (event: KeyboardEvent) => {
      const asked = sheetKey(event)
      if (asked === null || event.defaultPrevented || typing(event.target)) return
      event.preventDefault()
      if (asked === 'undo') void latest.current.undoLast()
      else latest.current.redoLast()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [blocked])

  return { reverse, undoLast, redoLast, next, redoNext, look, standing: standing && !blocked }
}
