/**
 * What the Worker lets through to a room: its health, a member's socket to
 * their Game's room, and a signed-in player's socket to their account room.
 */

import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import { MEMBER_HEADER } from './room'
import type { GameRoomStub } from './roomStubs'
import { rooms } from './roomStubs'
import type { SharedDb } from './shared/db'
import { isAway } from './shared/kithAway'
import { crossOrigin } from './shared/refusals'

export async function serveRoomsHealth(): Promise<Response> {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' }
  try {
    const [account, game] = await Promise.all([
      rooms().AccountRoom.getByName('health').health(),
      rooms().GameRoom.getByName('health').health()
    ])
    return new Response(JSON.stringify({ account, game }), { headers })
  } catch (error) {
    console.error('rooms health failed', error)
    return new Response(JSON.stringify({ error: 'rooms_unavailable' }), { status: 503, headers })
  }
}

/**
 * Who may open a Game's room, the one place the Worker decides it (ADR-064
 * §5): the session cookie's player, when the Game room counts
 * them a member and the Game is not hidden with its Kith.town campaign.
 */
async function signedInMember(
  request: Request,
  env: { SHARED: SharedDb; ADMIN_DISCORD_IDS?: string; DISCORD_CLIENT_ID?: string },
  gameId: string,
  identify: Identify
): Promise<string | null> {
  const who = await identify(request, env)
  if (who === null || (await isAway(env.SHARED, gameId))) return null
  const room = rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub
  const read = await room.act(who.person, 'read', undefined as never)
  return read.ok && read.value !== null ? who.person : null
}

/** Who signs the request in: `identityOf`, or a test's stand-in. */
type Identify = (request: Request, env: { SHARED: SharedDb }) => Promise<Identity | null>

/** A member's socket to their Game's room; anyone else, or another site's page, a 403. */
export async function serveGameSocket(
  request: Request,
  gameId: string,
  env: { SHARED: SharedDb; ADMIN_DISCORD_IDS?: string; DISCORD_CLIENT_ID?: string },
  identify: Identify = identityOf
): Promise<Response> {
  if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 })
  if (crossOrigin(request, env.DISCORD_CLIENT_ID)) return new Response(null, { status: 403 })
  const member = await signedInMember(request, env, gameId, identify)
  if (member === null) return new Response(null, { status: 403 })
  const answer = await forwardTo(rooms().GameRoom.getByName(gameId), request, member)
  // Hidden while they were connecting: sent away like whoever was there already.
  if (await isAway(env.SHARED, gameId))
    await (rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub).sendAway()
  return answer
}

/** The signed-in player's socket to their own account room; signed out or another site's page, a 403. */
export async function serveAccountSocket(
  request: Request,
  env: { SHARED: SharedDb; ADMIN_DISCORD_IDS?: string; DISCORD_CLIENT_ID?: string },
  identify: Identify = identityOf
): Promise<Response> {
  if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 })
  if (crossOrigin(request, env.DISCORD_CLIENT_ID)) return new Response(null, { status: 403 })
  const who = await identify(request, env)
  if (who === null) return new Response(null, { status: 403 })
  return forwardTo(rooms().AccountRoom.getByName(who.person), request, who.person)
}

/** The socket request on to `room`, as `member`'s (`MEMBER_HEADER`), with `more` headers set. */
function forwardTo(
  room: { fetch: (...args: never) => unknown },
  request: Request,
  member: string
): Promise<Response> {
  const headers = new Headers(request.headers)
  headers.set(MEMBER_HEADER, member)
  // The stub's fetch speaks workerd's Request and Response, the same objects at run time.
  const forward = room.fetch.bind(room) as unknown as (req: Request) => Promise<Response>
  return forward(new Request(request, { headers }))
}
