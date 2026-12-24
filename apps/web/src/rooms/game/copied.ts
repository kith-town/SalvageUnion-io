/**
 * The roster of a Game whose campaign Kith.town keeps (docs/architecture/kith.md §11): its name,
 * its Mediator and its players follow Kith.town's numbered copy, and an older one changes nothing.
 * Units stay whose they are: a new Mediator and a leaving player get what `setMediator` and
 * `leaving` give them.
 */

import type { TableEvent } from './events'
import type { GameRoomLogic } from './gameRoomLogic'
import type { Profile } from './roster'

/** Kith.town's copy as the Game's room takes it, everybody by the rooms' name for them. */
export type KeptRoster = {
  number: number
  name: string
  /** Who runs it: among `joins` when they weren't in it. */
  mediator: string
  /** Who is on the copy and may not be in the Game yet. */
  joins: ({ userId: string } & Profile)[]
  /** Who is in the Game and not on the copy; `removed`, by its Mediator here. */
  goes: { userId: string; removed: boolean }[]
}

/** Whether no newer copy came since `number`, and the Game still stands. */
export function isNewest({ store }: GameRoomLogic, number: number): boolean {
  const row = store.rows('select kith_number, disbanding_at from game where id = 1')[0]
  return row !== undefined && row.disbanding_at === null && Number(row.kith_number) <= number
}

/**
 * Everything of the copy but who goes, whose units are handed home first (`../../worker/leaving.ts`).
 * Answers the table's lines, or null when there was nothing to change.
 */
export function followCopy(
  logic: GameRoomLogic,
  copy: KeptRoster,
  at: number
): TableEvent[] | null {
  const { store, roster, opposition } = logic
  return store.sql.transaction(() => {
    store.rows('update game set kith_number = ? where id = 1', copy.number)
    const joined = copy.joins.filter(one => store.member(one.userId) === null)
    for (const one of joined) store.putMember({ mediator: false, joinedAt: at, ...one })
    const runs = store.members().filter(member => member.mediator)
    const already = opposition.mediates(copy.mediator)
    const handed = store.member(copy.mediator) !== null && !(already && runs.length === 1)
    if (handed) {
      // As `setMediator`: notes from before they had authors stay with whoever ran it.
      logic.plan.settle(at)
      roster.handTo(copy.mediator)
      opposition.handOver(copy.mediator, already)
    }
    const renamed = roster.renamed(copy.name)
    if (joined.length === 0 && !handed && !renamed) return null
    const { events } = logic
    return [
      ...joined
        .filter(one => one.userId !== copy.mediator)
        .flatMap(one => events.after(one.userId, 'redeem', {}, 'joined', {}, at)),
      ...(handed
        ? events.after(
            copy.mediator,
            'setMediator',
            { userId: copy.mediator, mediator: true },
            null,
            {},
            at
          )
        : [])
    ]
  })
}
