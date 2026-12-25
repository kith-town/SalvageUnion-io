/**
 * `POST /__rooms/games/:id/wiki`: a Game's wiki, which Kith.town keeps
 * (docs/architecture/kith.md §14), as the session cookie's player. Here only who asks and
 * that they are in the Game is checked: Kith.town says who may write what.
 * Its own route, not a call by name: a picture is sent as itself.
 */

import type { KithBinding } from 'kithtown/client'
import { answerKithWiki } from 'kithtown/kith/worker'
import { playGamesCopy } from '../messages/play-games'
import { playSafetyCopy } from '../messages/play-safety'
import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import type { SharedDb } from './shared/db'
import { membershipOf } from './shared/games'
import { kithLinkOf } from './shared/kith'
import { isAway } from './shared/kithAway'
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
  const signedIn = await identify(request, env)
  if (signedIn === null) return refuse(401, REFUSALS.signIn)
  const who = named(signedIn)
  const [seat, away] = await Promise.all([
    membershipOf(env.SHARED, gameId, who.person),
    isAway(env.SHARED, gameId)
  ])
  if (seat === null || away) return refuse(404, playGamesCopy('notInGame'))
  return answerKithWiki(request, {
    kith: env.KITH,
    viewer: who.discordId,
    campaignId: await kithLinkOf(env.SHARED, gameId),
    runner: playSafetyCopy('runner')
  })
}
