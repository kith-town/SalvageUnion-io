/**
 * A sheet's roll, sent to its Campaign (`channelBindings.postRoll`), which keeps
 * it in its Rolls and posts it to the Discord channel its Mediator bound, as the
 * bot's own roll card. A unit in no Campaign sends it nowhere. The roll stands
 * whatever comes of the post, so nothing waits for it; one Discord refused is
 * said, since the table never saw it.
 */

import { toast } from '../../components/index'
import { captureException } from '../../lib/observability'
import { buildRollCopy } from '../../messages/build-roll'
import { RoomUnreachable, roomCall } from '../../replica/roomCalls'
import { RoomDeclined } from '../../replica/roomSocket'
import type { RollUnit } from './sheetRoll.model'

export type RollMade = {
  table: string
  roll: number
  /** What it was for, where that is not the table itself. */
  label?: string | undefined
}

/** Rolls post one at a time, in the order they were made. */
let last: Promise<void> = Promise.resolve()

export function postRoll(unit: RollUnit, { table, roll, label }: RollMade): Promise<void> {
  const { id, gameId } =
    unit.kind === 'crawler' ? unit.crawler : unit.kind === 'mech' ? unit.mech : unit.pilot
  if (!gameId) return Promise.resolve()
  const pilot = unit.kind === 'crawler' ? null : unit.pilot
  const byGm = unit.kind !== 'crawler' && unit.byGm === true
  last = last.then(async () => {
    try {
      const posted = await roomCall('channelBindings.postRoll', {
        gameId,
        ...(pilot ? { pilotId: pilot.id } : {}),
        ...(byGm ? { forUnit: id } : {}),
        roll: { tableName: table, rolls: [roll], ...(label ? { label } : {}) }
      })
      if (posted.kind === 'failed')
        toast.error(buildRollCopy('notInDiscord', { why: posted.message }))
    } catch (error) {
      // Nothing answered: whether the Campaign has a channel is not known.
      if (error instanceof RoomUnreachable) return
      if (!(error instanceof RoomDeclined)) captureException(error)
      const why = error instanceof RoomDeclined ? error.message : buildRollCopy('noAnswer')
      // A Mediator's for a player who is no longer out is not kept either.
      toast.error(buildRollCopy(byGm ? 'notKept' : 'notInDiscord', { why }))
    }
  })
  return last
}
