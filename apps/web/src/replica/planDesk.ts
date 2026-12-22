/**
 * A Game's plan as this browser has it unsaved (`usePlanDraft`): the desk the
 * Mediator types on, by person and Game, and a copy of an unsaved draft on the
 * device. The copy is written as a save sets out and goes once it is kept, so
 * a tab closed on a save that never landed still has the words when Prep is
 * next opened. It is its author's: another account never reads it, and signing
 * out sends it, asks about one that could not be sent, and removes it
 * (`keptHere.model.ts`).
 */

import type { GamePlan } from 'game-domain/schemas/gamePlan'
import { GamePlanSchema } from 'game-domain/schemas/gamePlan'
import { planVersion } from '../lib/games/planVersion'
import { localStore } from '../lib/safeLocalStorage'
import { sessionAccount } from './persist'
import { roomCall } from './roomCalls'

/**
 * It outlives the page: a save still on its way when the Mediator leaves is
 * the next page's too, and what it is refused for waits there.
 */
export type PlanDesk = {
  /** What the Mediator has typed since the plan arrived; it wins over the kept copy. */
  draft: GamePlan | null
  /** Whether `draft` has still to be saved. */
  dirty: boolean
  /**
   * The versions a save from here may replace, each with the save it came of:
   * the one it was typed over (0), and this tab's own since the last kept.
   */
  known: Map<number, number>
  /** How many saves have set out from here. */
  saves: number
  /** The reads begun when a save from here was last answered; one no later than that is old. */
  answeredAt: number
  /** The last plan from here that was kept. */
  landed: GamePlan | null
  sending: number
  /** The plan kept in place of `draft`, until the Mediator picks one. */
  newer: GamePlan | null
  /**
   * The last save nobody answered, here or as the last page went. It may have
   * landed, so the same plan goes again under the same name (`plan.set`'s `saveId`).
   */
  unanswered: { saveId: string; version: number } | null
  /** The name of this desk's copy on the device, and the copy it last left there. */
  slot: string
  /** The copy this desk was opened on, until its words are kept or are in this desk's own copy. */
  opened: { name: string; text: string } | null
  copy: string | null
  openedAt: number
  views: Set<() => void>
}

/** One copy a desk, `<person>:<gameId>#<desk>`: two tabs on one Game never write over each other's. */
const PREFIX = 'su:plan-draft:'

/** When a sign-out last forgot them, for the other tabs' desks. */
const FORGOTTEN = 'su:plans-forgotten'

/** While a page shows it, or until a read shows what was typed on it as kept. */
const desks = new Map<string, PlanDesk>()

/** A person's Game; nobody's while who is signed in is not known. */
export const planDeskKey = (person: string | null, gameId: string): string =>
  `${person ?? ''}:${gameId}`

/** Nobody's plan leaves no copy: the next person here could open it. */
const isNobodys = (key: string): boolean => key.startsWith(':')

type Copy = { plan: GamePlan; was: number[]; saveId: string; at: number }

/**
 * A plan as it was typed. A field no save takes (a day in the year 20260) is
 * left out where a plan may go without it, so the words beside it are not lost.
 */
function readPlan(typed: unknown): GamePlan | null {
  const first = GamePlanSchema.safeParse(typed)
  if (first.success) return first.data
  for (const { path } of first.error.issues) {
    const field = path.at(-1)
    const holder = path
      .slice(0, -1)
      .reduce<unknown>((at, step) => (at as Record<PropertyKey, unknown>)?.[step], typed)
    if (field !== undefined && typeof holder === 'object' && holder !== null)
      Reflect.deleteProperty(holder, field)
  }
  return GamePlanSchema.safeParse(typed).data ?? null
}

function readCopy(text: string): Copy | null {
  try {
    const { plan: typed, was, saveId, at } = JSON.parse(text) as Record<string, unknown>
    const plan = readPlan(typed)
    if (plan === null || !Array.isArray(was) || typeof saveId !== 'string') return null
    return { plan, was: was.filter(v => typeof v === 'number'), saveId, at: Number(at) || 0 }
  } catch {
    return null
  }
}

/** What is kept under `name`; null too where the store refuses. */
function kept(name: string): string | null {
  try {
    return localStore()?.getItem(name) ?? null
  } catch {
    return null
  }
}

/** The copies whose name begins with `start`, by name. */
function copies(start: string): [string, string][] {
  try {
    return Object.keys(localStore() ?? {})
      .filter(name => name.startsWith(PREFIX + start))
      .flatMap(name => {
        const text = kept(name)
        return text === null ? [] : [[name, text] as [string, string]]
      })
  } catch {
    return []
  }
}

/** Remove a copy, unless it is another by now. */
function dropCopy(name: string, text: string): void {
  if (kept(name) !== text) return
  try {
    localStore()?.removeItem(name)
  } catch {
    // A store that refuses keeps what it had.
  }
}

function dropOpened(desk: PlanDesk): void {
  if (desk.opened !== null) dropCopy(desk.opened.name, desk.opened.text)
  desk.opened = null
}

/** A new save's name. Short: the room keeps a list of them. */
export const newSaveId = (): string => crypto.randomUUID().slice(0, 8)

/** Leave a copy of an unsaved `plan` on the device, and the save it goes as. */
export function keepCopy(key: string, desk: PlanDesk, plan: GamePlan, saveId: string): void {
  if (isNobodys(key)) return
  if (Number(kept(FORGOTTEN)) > desk.openedAt) {
    // Signed out in another tab since, this desk leaves nothing behind until its person is back.
    // A sign-in that only lapsed forgot nothing, and keeps its words.
    if (sessionAccount() !== key.slice(0, key.indexOf(':'))) return
    desk.openedAt = Date.now()
  }
  const was = [...desk.known.keys()]
  const text = JSON.stringify({ plan, was, saveId, at: Date.now() } satisfies Copy)
  try {
    localStore()?.setItem(desk.slot, text)
    desk.copy = text
    dropOpened(desk)
  } catch {
    // No store, or a full one: the draft lives only in this tab.
  }
}

/** The desk for `key`, opened on what this device still has unsaved. */
export function planDesk(key: string): PlanDesk {
  const open = desks.get(key)
  if (open !== undefined) return open
  // The newest: one another tab left waits for the next page to open here.
  const [found] = isNobodys(key)
    ? []
    : copies(`${key}#`)
        .flatMap(([name, text]) => {
          const copy = readCopy(text)
          return copy === null ? [] : [{ name, text, copy }]
        })
        .sort((a, b) => b.copy.at - a.copy.at)
  const copy = found?.copy ?? null
  const desk: PlanDesk = {
    draft: copy?.plan ?? null,
    dirty: copy !== null,
    known: new Map(copy?.was.map(version => [version, 0])),
    saves: 0,
    answeredAt: -1,
    landed: null,
    sending: 0,
    newer: null,
    unanswered: copy === null ? null : { saveId: copy.saveId, version: planVersion(copy.plan) },
    slot: `${PREFIX}${key}#${newSaveId()}`,
    opened: found ?? null,
    copy: null,
    openedAt: Date.now(),
    views: new Set()
  }
  desks.set(key, desk)
  return desk
}

/** A page shows `desk`: it is the one for `key` again, if leaving had dropped it. */
export function showPlanDesk(key: string, desk: PlanDesk): void {
  desks.set(key, desk)
}

/** Save number `save` is answered as kept: one put back to a version from before it is a change. */
export function planKept(desk: PlanDesk, save: number): void {
  for (const [version, from] of desk.known) if (from < save) desk.known.delete(version)
}

/** Every page showing the desk draws it again; one nobody shows, with nothing typed on it, goes. */
export function planDeskChanged(key: string, desk: PlanDesk): void {
  for (const draw of desk.views) draw()
  if (desk.dirty || desk.sending > 0 || desk.newer !== null) return
  if (desk.copy !== null) dropCopy(desk.slot, desk.copy)
  dropOpened(desk)
  desk.copy = null
  if (desk.views.size > 0 || desk.draft !== null) return
  if (desks.get(key) === desk) desks.delete(key)
}

/** How many Games have a plan of `person`'s still unsaved on this device. */
export const plansWaiting = (person: string | null): number =>
  person === null ? 0 : copies(`${person}:`).length

/** Send each. One another screen's plan was kept over stays, for its Mediator to choose, as does one that cannot be read. */
export async function sendPlansWaiting(person: string | null): Promise<void> {
  if (person === null) return
  await Promise.all(
    copies(`${person}:`).map(async ([name, text]) => {
      const copy = readCopy(text)
      const gameId = name.slice(PREFIX.length + person.length + 1, name.lastIndexOf('#'))
      if (
        copy === null ||
        (await roomCall('plan.set', {
          gameId,
          plan: copy.plan,
          was: copy.was,
          saveId: copy.saveId
        })) !== null
      )
        return
      dropCopy(name, text)
    })
  )
}

/** Signed out: nothing typed is left here, on the device or in this tab. */
export function forgetPlans(): void {
  for (const desk of desks.values()) {
    Object.assign(desk, {
      draft: null,
      dirty: false,
      newer: null,
      landed: null,
      copy: null,
      opened: null,
      unanswered: null
    })
    for (const draw of desk.views) draw()
  }
  desks.clear()
  const store = localStore()
  if (store === null) return
  for (const [name] of copies('')) store.removeItem(name)
  try {
    store.setItem(FORGOTTEN, String(Date.now()))
  } catch {
    // A store that takes nothing takes no other tab's copy either.
  }
}
