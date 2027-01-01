/**
 * `POST /__rooms/games/:id/wiki`: a Game's wiki, which Kith.town keeps
 * (docs/architecture/kith.md §14), as the session cookie's player. Here only who asks and
 * that they are in the Game is checked: Kith.town says who may write what.
 * Its own route, not a call by name: a picture is sent as itself.
 */

import type { KithBinding } from 'kithtown/client'
import { CampaignRefusal } from 'kithtown/kith/worker'
import { playGamesCopy } from '../messages/play-games'
import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import { kithDepsOf } from './kithDeps'
import type { SharedDb } from './shared/db'
import { isAway } from './shared/kithAway'
import { kithOf } from './shared/kithGames'
import { named } from './shared/people'
import { crossOrigin, REFUSALS } from './shared/refusals'

const refuse = (status: number, errorMessage: string): Response =>
  Response.json({ errorMessage }, { status, headers: { 'cache-control': 'no-store' } })

export async function serveGameWiki(
  request: Request,
  gameId: string,
  env: { SHARED: SharedDb; KITH?: KithBinding; ADMIN_DISCORD_IDS?: string },
  identify: (request: Request, env: { SHARED: SharedDb }) => Promise<Identity | null> = identityOf
): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  // The cookie alone must not write for another site's page.
  if (crossOrigin(request)) return refuse(403, REFUSALS.crossOrigin)
  const [signedIn, away] = await Promise.all([identify(request, env), isAway(env.SHARED, gameId)])
  if (signedIn === null) return refuse(401, REFUSALS.signIn)
  if (away) return refuse(404, playGamesCopy('notInGame'))
  try {
    return await kithOf(kithDepsOf(env)).wiki(named(signedIn), gameId, request)
  } catch (error) {
    if (!(error instanceof CampaignRefusal)) throw error
    return refuse(error.status, error.message)
  }
}
