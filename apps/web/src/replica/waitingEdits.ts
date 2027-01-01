/**
 * The edits that wait in this browser (ADR-063 decision 9): the kit's queue
 * (`kithtown/saving`) over the device's copy (`persist.ts`), which every tab
 * shares. One waits for its room, or is set aside for the player: one the room
 * will not take (`refusedEdits`), or a value changed here and somewhere else
 * too (`openQuestions`). `outbox.ts` adds to it and sends from it.
 */

import { alignUnit, isPick } from 'game-domain/ops/align'
import type { OpInput } from 'game-domain/ops/applyOp'
import type { EntityRef } from 'game-domain/schemas/entity'
import type { Clash } from 'kithtown/saving'
import { fieldsOf, isBookkeeping, sameValue } from 'kithtown/saving'
import type { Queue, Send, Waiting } from 'kithtown/saving/browser'
import { createQueue } from 'kithtown/saving/browser'
import { sharedCopy } from '../messages/components-shared'
import { noteFold } from './madeHere'
import { keepOutbox as keepOnDevice, readOutbox } from './persist'
import { goesTogether, SHEET_AUTO } from './provenance'
import { holdOutboxUnkept } from './unsaved'

export type UnitKind = EntityRef['type']
/** Which unit an edit is of, and the Game it was made in. */
export type Place = { unit: UnitKind; gameId: string | null }

/**
 * One edit as the device keeps it. A page from before the kit's queue reads the
 * same records and sends or shows them as its own, so a field is only ever added:
 * a question (`ask`) has `refused` too, and there it is an edit to apply again.
 */
type Write = Place & {
  op: OpInput
  /** What its fields held before it; one kept by an older version may have none. */
  was?: Record<string, unknown>
  made: number
  times?: Readonly<Record<string, number>>
  sent?: true
  refused?: string
  ask?: Clash
}

/** An edit the room did not take, kept until the player answers it. */
export type RefusedEdit = Pick<Write, 'unit' | 'op' | 'was'> & { refused: string }
/** A value changed here and somewhere else: the room has `ask.theirs`, and `op` would make it `ask.mine`. */
export type Question = Pick<Write, 'unit' | 'op' | 'was'> & { ask: Clash }

const byAge = (a: Write, b: Write) => a.made - b.made

const asWaiting = ({ op, was = {}, made, times, sent, refused, ask }: Write): Waiting => ({
  op,
  was,
  made,
  ...(times && { times }),
  ...(sent && { sent }),
  ...(refused !== undefined && { aside: ask ? { ask } : { why: refused } })
})

function asWrite(place: Place, { op, was, made, times, sent, aside }: Waiting): Write {
  return {
    ...place,
    op: op as OpInput,
    // Half of what an older version did not keep would mislead.
    ...(Object.keys(was).length > 0 && { was }),
    made,
    ...(times && { times }),
    ...(sent && { sent }),
    ...(aside &&
      ('ask' in aside
        ? { ask: aside.ask, refused: sharedCopy('changedTwice') }
        : { refused: aside.why }))
  }
}

/** A value that can be put to the player as it is: of the rest, the later edit wins. */
const isPlain = (value: unknown) =>
  value === undefined || value === null || typeof value !== 'object'

/** What one choice has picked, or nothing: not all the picks of a part taken off. */
const isPicks = (value: unknown) => value === undefined || Array.isArray(value)

const isSame = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((each, at) => each === b[at])

/** A payment and what it paid for, or any other act on more than one value, unless others were folded into it. */
const isOneAct = ({ op, times }: Waiting) =>
  times === undefined &&
  goesTogether(op as OpInput) &&
  fieldsOf(op).filter(field => !isBookkeeping(field)).length > 1

/**
 * This tab's edits, sent by `send`. Those that wait on a unit that `isOnlineOnly`, a crawler or
 * somebody else's sheet, never reach the device: they land now or are refused, and no later page
 * sends them.
 */
export function createWaitingEdits(send: Send, isOnlineOnly: (unitId: string) => boolean) {
  /** As last read and written, oldest first; null before the first read, and once the session ends. */
  let held: readonly Write[] | null = null
  let reading: Promise<void> | null = null
  /** Which session these are of: what an earlier one still had under way changes nothing. */
  let session = 0
  const places = new Map<string, Place>()

  // ── The device ───────────────────────────────────────────────────────────

  /** The ops the device does not hold as they are here (yet). */
  const unkept = new Set<string>()
  /** Which writing last put each op on the device from here. */
  const lastPut = new Map<string, number>()
  /** Those dropped here, and whether the device has let them go: a slower read must not bring one back. */
  const dropped = new Map<string, boolean>()
  let writes = 0
  let saving: Promise<void> = Promise.resolve()

  /** Put and drop on the device, in the order asked; what it could not keep is unsaved until it is gone. */
  function save(puts: readonly Write[], drops: readonly string[]): void {
    if (puts.length === 0 && drops.length === 0) return
    const mine = session
    const turn = ++writes
    for (const id of drops) dropped.set(id, false)
    for (const { op } of puts) {
      unkept.add(op.id)
      lastPut.set(op.id, turn)
      dropped.delete(op.id)
    }
    saving = saving.then(async () => {
      if (mine !== session) return
      const kept = await keepOnDevice(
        puts.map(write => ({ id: write.op.id, made: write.made, write })),
        drops
      )
      if (mine !== session) return
      for (const { op } of puts) if (kept && lastPut.get(op.id) === turn) unkept.delete(op.id)
      for (const id of drops) {
        // Put back since.
        if (!dropped.has(id)) continue
        unkept.delete(id)
        if (kept) dropped.set(id, true)
      }
      holdOutboxUnkept(unkept.size > 0)
    })
  }

  /** Once the device has answered every write so far. */
  const keptOnDevice = (): Promise<void> => saving

  /** The device's edits, on first use. */
  function loaded(): Promise<void> {
    if (held !== null) return Promise.resolve()
    const mine = session
    reading ??= readOutbox<Write>().then(kept => {
      if (mine !== session) return
      held = kept ?? []
      reading = null
      told()
    })
    return reading
  }

  /**
   * The edits as other tabs have left the device since: theirs join (one closed
   * offline sends nothing itself), and one they sent, folded or answered goes.
   * What was written here while the device was read stands, and so does what it
   * never kept.
   */
  async function refreshed(): Promise<void> {
    await loaded()
    const mine = session
    const from = writes
    const standing = new Set(unkept)
    const gone = [...dropped].filter(([, isGone]) => isGone).map(([id]) => id)
    const device = await readOutbox<Write>()
    if (device === null || mine !== session || held === null) return
    const isHere = ({ op, refused }: Write) =>
      standing.has(op.id) ||
      (lastPut.get(op.id) ?? 0) > from ||
      (refused === undefined && isOnlineOnly(op.unitId))
    const there = new Map(device.map(write => [write.op.id, write]))
    const next = held.flatMap(write => {
      const kept = there.get(write.op.id)
      there.delete(write.op.id)
      if (isHere(write)) return [write]
      return kept === undefined ? [] : [sameValue(kept, write) ? write : kept]
    })
    for (const [id, write] of there) if (!dropped.has(id)) next.push(write)
    for (const id of gone) if (dropped.get(id) === true) dropped.delete(id)
    held = next.sort(byAge)
    told()
  }

  // ── The queue ────────────────────────────────────────────────────────────

  /** Where a unit's edits go: as its latest was made. */
  function placeOf(unitId: string): Place {
    const write = held?.find(({ op }) => op.unitId === unitId)
    return places.get(unitId) ?? { unit: write?.unit ?? 'pilot', gameId: write?.gameId ?? null }
  }

  function write(unitId: string, next: readonly Waiting[]): void {
    if (held === null) return
    const before = new Map(held.filter(w => w.op.unitId === unitId).map(w => [w.op.id, w]))
    const place = placeOf(unitId)
    const puts: Write[] = []
    const now = next.map(each => {
      const old = before.get(each.op.id)
      before.delete(each.op.id)
      const made = asWrite(place, each)
      if (old !== undefined && sameValue(old, made)) return old
      if (made.refused !== undefined || !isOnlineOnly(unitId)) puts.push(made)
      return made
    })
    held = [...held.filter(w => w.op.unitId !== unitId), ...now].sort(byAge)
    save(puts, [...before.keys()])
    told()
  }

  /** The units a run asked about, for the edit whose run it was (`outbox.ts`). */
  const askedAbout = new Set<string>()

  const queue: Queue = createQueue({
    store: { read: () => (held ?? []).map(asWaiting), write },
    send,
    // The room's `applied` has brought its copy already (`roomSocket.ts`).
    settled: () => undefined,
    align: alignUnit,
    asksAside: true,
    asks: ({ path, mine, theirs }) =>
      [mine, theirs].every(isPlain) || (isPick(path) && [mine, theirs].every(isPicks)),
    together: edit => (isOneAct(edit) ? sharedCopy('changedTwice') : undefined),
    ask: asks => {
      for (const { unitId } of asks) askedAbout.add(unitId)
    },
    renamed: noteFold,
    isAuto: source => source === SHEET_AUTO.source
  })

  /** The next edit of `unitId` is made here. */
  const notePlace = (unitId: string, place: Place): void => void places.set(unitId, place)

  // ── What is set aside for the player ─────────────────────────────────────

  let refusedNow: readonly RefusedEdit[] = []
  let asksNow: readonly Question[] = []
  const heard = new Set<() => void>()

  /** Publish what is set aside, when that changed. */
  function told(): void {
    const refused = (held ?? []).filter(
      (w): w is Write & RefusedEdit => w.refused !== undefined && w.ask === undefined
    )
    const asks = (held ?? []).filter((w): w is Write & Question => w.ask !== undefined)
    if (isSame(refused, refusedNow) && isSame(asks, asksNow)) return
    refusedNow = refused
    asksNow = asks
    for (const listener of [...heard]) listener()
  }

  /** The refused edits as they stand, oldest first. */
  const refusedEdits = (): readonly RefusedEdit[] => refusedNow
  /** The values changed in two places that the player has not settled, oldest first. */
  const openQuestions = (): readonly Question[] => asksNow

  /** Hear either change; answers the unsubscribe. */
  function onSetAside(listener: () => void): () => void {
    heard.add(listener)
    return () => heard.delete(listener)
  }

  /** The session ended: what waited is nobody's now (the device's copy goes with the rows). */
  function forgetWaiting(): void {
    session += 1
    held = null
    reading = null
    told()
    places.clear()
    unkept.clear()
    dropped.clear()
    lastPut.clear()
    askedAbout.clear()
    holdOutboxUnkept(false)
  }

  return {
    queue,
    loaded,
    refreshed,
    keptOnDevice,
    placeOf,
    notePlace,
    askedAbout,
    refusedEdits,
    openQuestions,
    onSetAside,
    forget: forgetWaiting
  }
}
