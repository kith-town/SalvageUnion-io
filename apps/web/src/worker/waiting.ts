/**
 * `GET /__rooms/waiting`: what waits on the session cookie's player, for the
 * count in every page's header (`<st-waiting>`): their Inbox on Kith.town, and
 * the pilots and mechs a Mediator edited (docs/architecture/kith.md §15).
 */

import type { KithBinding } from 'kithtown/client'
import type { Waiting, WaitingEdit } from 'kithtown/kith/core'
import { appPath } from '../lib/appBase'
import { compositionsCopy } from '../messages/components-compositions'
import type { Identity } from './auth/index'
import { identityOf } from './auth/index'
import { kithDepsOf } from './kithDeps'
import type { GameRoomStub } from './roomStubs'
import type { SharedDb } from './shared/db'
import { gamesOf } from './shared/games'
import { kithOf } from './shared/kithGames'
import { named } from './shared/people'

/** Their sheets a Mediator edited, newest first. A room that doesn't answer leaves only its own out. */
async function editsOf(
  db: SharedDb,
  game: (gameId: string) => Pick<GameRoomStub, 'gmEdited'>,
  person: string
): Promise<WaitingEdit[]> {
  const games = await gamesOf(db, person)
  const found = await Promise.all(
    games
      .filter(({ mediator }) => !mediator)
      .map(({ gameId }) =>
        game(gameId)
          .gmEdited(person)
          .catch((error: unknown) => {
            console.error('no GM edits read from a Campaign', gameId, error)
            return []
          })
      )
  )
  return found
    .flat()
    .sort((a, b) => b.at - a.at)
    .map(({ id, kind, name, at }) => ({
      id,
      at,
      name: name ?? compositionsCopy(kind === 'pilot' ? 'yourPilot' : 'yourMech'),
      href: appPath(`/${kind}s/${encodeURIComponent(id)}`)
    }))
}

export async function serveWaiting(
  request: Request,
  env: { SHARED: SharedDb; KITH?: KithBinding; ADMIN_DISCORD_IDS?: string },
  identify: (request: Request, env: { SHARED: SharedDb }) => Promise<Identity | null> = identityOf,
  deps = kithDepsOf(env)
): Promise<Response> {
  const headers = { 'cache-control': 'no-store' }
  if (request.method !== 'GET') return new Response(null, { status: 405, headers })
  const who = await identify(request, env)
  if (who === null) return new Response(null, { status: 401, headers })
  const [items, edits] = await Promise.all([
    kithOf(deps).inbox(named(who)),
    editsOf(deps.db, deps.game, who.person)
  ])
  return Response.json({ account: who.accountId, items, edits } satisfies Waiting, { headers })
}
