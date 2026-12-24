/** What Kith.town's calls and the nightly job reach outside a player's own request. */

import type { BotRelay } from 'game-domain/botWire'
import type { KithBinding } from 'kithtown/client'
import type { GameRoomStub } from './roomStubs'
import { rooms } from './roomStubs'
import type { SharedDb } from './shared/db'
import type { CallDeps } from './shared/gameCalls'

export type KithEnv = { SHARED: SharedDb; BOT?: BotRelay; KITH?: KithBinding }

export function kithDepsOf(env: KithEnv) {
  return {
    db: env.SHARED,
    game: (gameId: string) => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub,
    account: (person: string) =>
      rooms().AccountRoom.getByName(person) as unknown as ReturnType<CallDeps['account']>,
    bot: env.BOT,
    kith: env.KITH,
    newId: () => crypto.randomUUID()
  }
}
