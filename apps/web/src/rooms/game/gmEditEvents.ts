import type { GameActName } from './acts'
import type { Stored } from './eventLines'
import { namesOf } from './eventLines'
import type { EventsBefore, TableEvent } from './events'
import { GameEvents } from './events'
import { isGmEdit } from './gmEdits'
import type { GameStore } from './store'

/**
 * The table's events, where each line a Mediator's edit of a player's
 * sheet writes (`isGmEdit`) says for whom ("Pickle · HP 8 → 5 · Sam
 * for Alex") and names them (`standIn`). A line is theirs by the
 * unit whose vital it changed. A merged repeat keeps it (`mergeLine`).
 */
export class GmEditEvents extends GameEvents {
  constructor(
    private readonly rows: GameStore,
    newId: () => string
  ) {
    super(rows, newId)
  }

  override after(
    actor: string,
    name: GameActName,
    args: unknown,
    value: unknown,
    before: EventsBefore,
    at: number
  ): TableEvent[] {
    const events = super.after(actor, name, args, value, before, at)
    if (this.rows.member(actor)?.mediator !== true) return events
    const names = namesOf(this.rows)
    return events.map(event => {
      const row = this.rows.rows('select after from change_log where id = ?', event._id)[0]
      if (row === undefined) return event
      const stored = JSON.parse(String(row.after)) as Stored
      if (stored.standIn !== undefined) return { ...event, standIn: stored.standIn.userId }
      const unitId = vitalUnit(stored)
      const unit = unitId === null ? null : this.rows.unit(unitId)
      if (unit === null || unit.ownerId === null) return event
      if (!isGmEdit(this.rows, actor, unit)) return event
      const suffix = ` · ${names(actor)?.name ?? 'A member'} for ${names(unit.ownerId)?.name ?? 'a member'}`
      const next: Stored = {
        ...stored,
        text: `${stored.text}${suffix}`,
        standIn: { userId: unit.ownerId, said: suffix }
      }
      this.rows.rows(
        'update change_log set after = ? where id = ?',
        JSON.stringify(next),
        event._id
      )
      return { ...event, text: next.text, standIn: unit.ownerId }
    })
  }
}

/** The unit a vital's line changed: its key is `v:<unit id>:<field>`. */
function vitalUnit(stored: Stored): string | null {
  const key = stored.vital === undefined ? undefined : (stored.key ?? stored.ends)
  const match = key === undefined ? null : /^v:(.+):[^:]+$/.exec(key)
  return match?.[1] ?? null
}
