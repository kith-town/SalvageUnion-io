/**
 * `POST /__rooms/call`: one Games call by its name, as the session
 * cookie's player (`./shared/gameCalls.ts` has the calls and their rules).
 */

import type { BotRelay } from 'game-domain/botWire'
import type { KithBinding } from 'kithtown/client'
import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import { logRefused } from './refused'
import type { GameRoomStub } from './roomStubs'
import { rooms } from './roomStubs'
import type { SharedDb } from './shared/db'
import type { CallDeps } from './shared/gameCalls'
import { gameCall } from './shared/gameCalls'
import { setUpAfter } from './shared/kith'
import { crossOrigin } from './shared/refusals'

type AccountStub = ReturnType<CallDeps['account']>

/** `POST /__rooms/call`: one call, as the session cookie's player. */
export async function serveGameCall(
  request: Request,
  env: {
    BOT?: BotRelay
    KITH?: KithBinding
    SHARED: SharedDb
    ADMIN_DISCORD_IDS?: string
    TEST_AUTH?: string
  },
  identify: (request: Request, env: { SHARED: SharedDb }) => Promise<Identity | null> = identityOf,
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response> {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' }
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  // The cookie alone must not make a call for another site's page.
  if (crossOrigin(request)) return new Response(null, { status: 403 })
  const said = (await request.json().catch(() => null)) as { name?: unknown; args?: unknown } | null
  if (typeof said?.name !== 'string') return new Response(null, { status: 400 })
  const asking = identify(request, env)
  const deps: CallDeps = {
    db: env.SHARED as unknown as SharedDb,
    game: gameId => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub,
    account: person => rooms().AccountRoom.getByName(person) as unknown as AccountStub,
    bot: env.BOT,
    // A test build has no Kith.town beside it, and still starts Campaigns.
    kith: env.TEST_AUTH === 'true' ? undefined : env.KITH,
    newId: () => crypto.randomUUID(),
    ...(waitUntil ? { waitUntil } : {})
  }
  try {
    const answer = await gameCall(said.name, said.args, asking, deps)
    const who = await asking
    // A Game it made gets its Kith.town side, after the answer (kith.md §1).
    await setUpAfter(deps, who, { name: said.name, args: said.args, answer })
    if (answer === null) return new Response(null, { status: 404 })
    if (!answer.ok) logRefused(said.name, answer.refusal)
    return new Response(JSON.stringify(answer), { headers })
  } catch (error) {
    console.error('a Campaign call failed', said.name, error)
    return new Response(JSON.stringify({ error: 'call_failed' }), { status: 500, headers })
  }
}
