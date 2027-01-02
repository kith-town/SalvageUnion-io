/**
 * A sheet's roll kept in its Campaign's room, for the Rolls list on Overview
 * (play.md §7), whether or not the Campaign has a channel. The bot keeps its
 * own (`../botGateway.ts` `logRoll`).
 */

import { CORE_MECHANIC_TABLE } from 'game-domain/botWire'
import { NO_EFFECT, rollOnTable, SalvageUnionReference } from 'salvageunion-reference'
import type { GameRoomStub } from '../roomStubs'
import { act } from './unitHomes'

/** The longest text kept for what was rolled, and for where it landed. */
const KEPT_MAX = 160

/** Where the dice land on the table: nothing for one this site doesn't know. */
async function outcomeOf(tableName: string, rolls: readonly number[]): Promise<string> {
  await SalvageUnionReference.preload(['roll-tables'])
  const queue = [...rolls]
  const table = SalvageUnionReference.RollTables.getByName(tableName)?.table
  if (table === undefined) return ''
  const landed = rollOnTable(table, () => queue.shift() ?? 1)
  if (!landed.success) return ''
  if (landed.kind === 'no-effect') return NO_EFFECT
  return (landed.label ?? landed.value).slice(0, KEPT_MAX)
}

/**
 * `character` is the pilot it was rolled for: null for a crawler's roll, or a pilot they can't
 * see. `roller` is the pilot, or else the player; `byGm`, their Mediator rolled while they were out.
 */
export async function keepRoll(
  room: GameRoomStub,
  person: string,
  { tableName, rolls, label }: { tableName: string; rolls: number[]; label?: string | undefined },
  { roller, character, byGm }: { roller: string; character: string | null; byGm: boolean }
): Promise<void> {
  const what = (label ?? tableName).slice(0, KEPT_MAX)
  const outcome = await outcomeOf(tableName, rolls)
  await act(room, person, 'changeLog.appendChangeLog', {
    entries: [
      {
        entityType: 'game',
        field: 'roll',
        after: {
          // The line the Campaign's events read.
          description: [roller, what, rolls.join(', '), ...(outcome ? [outcome] : [])].join(' · '),
          result: {
            kind: tableName === CORE_MECHANIC_TABLE ? 'core' : 'table',
            roll: rolls[0] ?? null,
            outcome
          },
          what,
          rolls,
          ...(character === null ? {} : { character }),
          ...(byGm ? { byGm: true } : {})
        },
        source: 'sheet',
        ts: Date.now()
      }
    ]
  })
}
