import type { z } from 'salvageunion-reference/zod'
import type { ACCOUNT_SOCKET_ACTS, SHELF_ACTS } from '../game/socketActs'
import { entityLog } from '../ops'
import type { AccountRoomLogic } from './accountRoomLogic'

/** The Shelf's own acts are answered apart (`worker/shelfActs.ts`), since one reads the shared database. */
type Acts = Omit<typeof ACCOUNT_SOCKET_ACTS, keyof typeof SHELF_ACTS>
type Args<N extends keyof Acts> = z.infer<Acts[N]>
type Context = { room: AccountRoomLogic; actor: string; at: number }

/**
 * Every act the player's socket may send their account room
 * (`ACCOUNT_SOCKET_ACTS`): their units and links.
 */
export const ACCOUNT_ACTS: { [N in keyof Acts]: (c: Context, a: Args<N>) => unknown } = {
  createUnit: (c, a) => c.room.shelf.create(c.actor, { ...a, at: c.at }),
  removeUnit: (c, a) => c.room.shelf.remove(c.actor, a.unitId),
  drawLink: (c, a) => c.room.shelf.drawLink(c.actor, a.link),
  removeLink: (c, a) => c.room.shelf.removeLink(c.actor, a.link),
  'changeLog.forEntity': (c, a) => entityLog(c.room.shelf.history(c.actor, a.entityId))
}

/** The acts that change nothing a socket carries. */
export const ACCOUNT_READ_ACTS: ReadonlySet<keyof Acts> = new Set(['changeLog.forEntity'])
