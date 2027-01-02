import { memberName } from 'game-domain/memberName'
import type { StoredRoll } from './log'
import { isPrivateRoll, rollLineFor } from './log'
import type { GameStore } from './store'

/**
 * The Campaign's rolls, newest first, for the Rolls list on its Overview
 * (play.md §3). They are never pruned, so the list goes back to the first one.
 * A private roll is a Mediator's alone, and a veiled one reads as its veiled
 * line to a player, as in `events.ts`.
 */

/** A page of rolls. */
const SERVED = 30

/** The last roll of the page before. */
export type RollsAfter = { at: number; id: string }

/** A roll as the list reads it. */
export type RollLine = {
  id: string
  at: number
  /** The member who rolled. */
  who: string
  /** Whose character it was rolled for, when a sheet or its line says. */
  character?: string
  what: string
  /** The dice, as rolled; none on a row whose line names none. */
  dice: string
  /** Where they landed on the table; none where that isn't known. */
  outcome: string
  /** The Mediator rolled it for the player whose character it is. */
  byGm?: true
  private?: true
}

export type RollsPage = { rolls: RollLine[]; more: boolean }

const DICE = /^\d+(, \d+)*$/
/** What signs a Mediator's rolls from Play. */
const MEDIATOR = 'Mediator'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

type Said = Pick<RollLine, 'character' | 'what' | 'dice' | 'outcome' | 'byGm'>

/** A row a sheet wrote keeps each part; the bot's and Play's keep one line, "who · what · dice · outcome". */
function said(after: unknown, mediates: boolean, who: string, fromDiscord: boolean): Said {
  const roll = after as StoredRoll | null
  if (typeof roll?.what === 'string') {
    const { outcome } = (roll.result ?? {}) as { outcome?: unknown }
    const character = text(roll.character)
    return {
      ...(character === '' ? {} : { character }),
      what: roll.what,
      dice: Array.isArray(roll.rolls) ? roll.rolls.join(', ') : '',
      outcome: text(outcome),
      ...(roll.byGm === true ? { byGm: true as const } : {})
    }
  }
  const [subject = '', ...rest] = rollLineFor(after, mediates).description.split(' · ')
  // The last number is the dice: a name before it may be one too.
  const at = rest.reduce((last, part, i) => (DICE.test(part) ? i : last), -1)
  // A veiled line signs itself "Mediator rolled".
  const own = fromDiscord || subject === who || subject.startsWith(MEDIATOR) || subject === ''
  return {
    ...(own ? {} : { character: subject }),
    what: (at === -1 ? rest : rest.slice(0, at)).join(' · '),
    dice: at === -1 ? '' : (rest[at] ?? ''),
    outcome: at === -1 ? '' : rest.slice(at + 1).join(' · ')
  }
}

export function rollsPage(store: GameStore, actor: string, after?: RollsAfter): RollsPage {
  const reader = store.member(actor)
  if (reader === null) return { rolls: [], more: false }
  const members = store.members()
  const nameOf = (userId: string) => {
    const at = members.findIndex(member => member.userId === userId)
    return at === -1 ? 'A member' : memberName(members[at]?.displayName ?? null, at)
  }
  const rows = store.rows(
    `select id, after, source, actor_id, ts from change_log
     where field = 'roll' and (ts < ? or (ts = ? and id > ?))
       and (? or coalesce(json_extract(after, '$.private'), 0) = 0
              or coalesce(json_extract(after, '$.revealed'), 0) = 1)
     order by ts desc, id limit ?`,
    after?.at ?? Number.MAX_SAFE_INTEGER,
    after?.at ?? Number.MAX_SAFE_INTEGER,
    after?.id ?? '',
    reader.mediator ? 1 : 0,
    SERVED + 1
  )
  const rolls = rows.slice(0, SERVED).map((row): RollLine => {
    const kept = typeof row.after === 'string' ? (JSON.parse(row.after) as unknown) : null
    const who = row.actor_id == null ? 'A member' : nameOf(String(row.actor_id))
    return {
      id: String(row.id),
      at: Number(row.ts),
      who,
      ...said(kept, reader.mediator, who, row.source === 'discord'),
      ...(isPrivateRoll(kept) ? { private: true as const } : {})
    }
  })
  return { rolls, more: rows.length > SERVED }
}
