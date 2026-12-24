/**
 * Once a night, each copy of a Kith.town campaign here against the campaign itself
 * (docs/architecture/kith.md §11). Kith sends every change and asks until it is answered, so
 * there should be nothing to find: what differs is put right and said, as an error in Workers
 * Issues.
 */

import { newestCopy } from 'kithtown/kith/worker'
import { reportError } from '../errorReports'
import type { CopyDeps } from './kithCopy'
import { heldCopy, settle, takeCopy, unlink } from './kithCopy'

const WHERE = 'cron.kith'

/** Never throws, so it is never in the way of the job it runs beside. How many differed. */
export async function checkCopies(deps: CopyDeps): Promise<number> {
  const { db, kith } = deps
  if (kith === undefined) return 0
  let differ = 0
  const say = (message: string, gameId: string, more: Record<string, unknown> = {}) => {
    differ++
    reportError(new Error(message), { where: WHERE, gameId, ...more })
  }
  const check = async (gameId: string): Promise<void> => {
    const held = await heldCopy(db, gameId)
    if (held === null) return say('A Campaign on Kith.town has no copy here', gameId)
    const newest = await newestCopy(kith, held.link, held.number)
    // Kith can't say: tomorrow, then. Or a copy came the usual way while it was asked.
    if (newest === null || (await heldCopy(db, gameId))?.number !== held.number) return
    if (newest === 'gone') {
      await unlink(deps, gameId)
      return say('A Campaign here is linked no more, and Kith.town had not said', gameId)
    }
    // What the copy here already said, and the Game did not have.
    const settled = await settle(deps, gameId)
    if (settled && settled.changed.length > 0)
      say('A Campaign here was not as its copy', gameId, { differs: settled.changed.join(', ') })
    if (newest.number > held.number) {
      await takeCopy(deps, newest)
      say('A copy from Kith.town was missed', gameId, { held: held.number, now: newest.number })
    }
  }
  try {
    const { results } = await db
      // In no order, so a night that can't reach them all misses others the next.
      .prepare('select game_id from kith_links order by random()')
      .all<{ game_id: string }>()
    for (const { game_id } of results)
      await check(game_id).catch(error => reportError(error, { where: WHERE, gameId: game_id }))
  } catch (error) {
    reportError(error, { where: WHERE })
  }
  return differ
}
