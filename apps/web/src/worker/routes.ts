/**
 * The site Worker's routes: each is an Astro endpoint (`astro/worker/route.ts`,
 * injected at its pattern by `astro/build/workerRoutes.ts`), which the
 * Cloudflare adapter runs for a request no file answers, and for everything
 * under `/build` and `/play` (`run_worker_first`). Astro picks the route by
 * its pattern; the route here answers it, or hands a path it has nothing at
 * to `miss`.
 *
 *   - `errors`: `POST /__errors` → a browser error report, logged for
 *     Workers Issues (`errorReports.ts`).
 *   - `auth`: `/auth/*` → sign-in, sign-out, who is signed in, and account
 *     export and deletion (`./auth/`).
 *   - `app`: `/build`, `/play` and below → the app (`./app.ts`); a file it
 *     does not have is a miss.
 *   - `rooms`: `/__rooms/*` → each room kind's schema version (`health`), a
 *     member's socket to a Game's room, the signed-in player's socket to
 *     their account room (`./roomRoutes.ts`), one Games call by its name
 *     (`call`, `./gameCalls.ts`), and the player's profile and
 *     feedback, an admin's metrics, and the build floor (`./accountRoutes.ts`).
 *   - `shared`: `/__shared/*` → public sheets, previews, Homebrew's standing
 *     and moderation, and crew patterns, from the shared database
 *     (`./sharedRoutes.ts`).
 *   - `photos`: `/__photos` → an entity photo uploaded to or served from R2
 *     (`./photos.ts`).
 *   - `homebrew`: `GET /homebrew/patterns.json` → the players' shared
 *     patterns for the SRD's pages (`./homebrew.ts`).
 *   - `miss`: the site's miss (`./miss.ts`). A reference page's `*.og.png`
 *     is a built file (`astro/build/ogCards.ts`), so it never gets here.
 */

import { d1Sql } from 'kithtown/worker/d1'
import type { SessionAnswer } from '../lib/auth/paths'
import { AUTH_PATHS } from '../lib/auth/paths'
import { buildAccountCopy } from '../messages/build-account'
import {
  ACCOUNT_PATHS,
  accountSocketPath,
  gameOfSocketPath,
  ROOMS_CALL_PATH,
  ROOMS_HEALTH_PATH
} from '../rooms/routes'
import { accountExportOf, isAccountPath, serveAccount } from './accountRoutes'
import { serveApp } from './app'
import { handleAuth } from './auth/index'
import type { Env } from './env'
import { handleErrorReport } from './errorReports'
import { serveGameCall } from './gameCalls'
import { serveHomebrew } from './homebrew'
import { serveMiss } from './miss'
import { isPhotosPath, servePhotos } from './photos'
import { serveAccountSocket, serveGameSocket, serveRoomsHealth } from './roomRoutes'
import type { GameRoomStub } from './roomStubs'
import { rooms } from './roomStubs'
import type { WorkerRouteName } from './routeTable'
import { deleteRoomAccount } from './shared/accountDeletion'
import type { SharedDb } from './shared/db'
import { arrived, moveState, named, PAUSED } from './shared/people'
import { isSharedPath, serveShared } from './sharedRoutes'

/** `waitUntil`: the request's, for work that outlives the answer. */
type Serve = (
  request: Request,
  env: Env,
  waitUntil?: (work: Promise<unknown>) => void
) => Promise<Response>

/** Sign-in: Discord's OAuth, the session, and account export and deletion. */
async function auth(
  request: Request,
  env: Env,
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response> {
  const res = await handleAuth(request, {
    sql: d1Sql(env.SHARED),
    discord:
      env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
        ? { clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET }
        : undefined,
    callbackOrigin: env.AUTH_CALLBACK_ORIGIN,
    adminIds: env.ADMIN_DISCORD_IDS,
    removeAccount: async who => {
      if ((await moveState(env.SHARED)).paused)
        return Response.json({ errorMessage: PAUSED }, { status: 409 })
      return deleteRoomAccount(await named(env.SHARED, who), {
        db: env.SHARED as unknown as SharedDb,
        game: gameId => rooms().GameRoom.getByName(gameId) as unknown as GameRoomStub,
        account: person => rooms().AccountRoom.getByName(person),
        kith: env.KITH,
        waitUntil
      })
    },
    exportAccount: who =>
      named(env.SHARED, who)
        .then(known => accountExportOf(env, known))
        .catch(exportFailed),
    testAuth: env.TEST_AUTH === 'true',
    kith: env.KITH
  })
  if (res?.ok && new URL(request.url).pathname.startsWith(AUTH_PATHS.session)) {
    return sessionAs(res, env)
  }
  if (res?.status === 503 && request.method === 'GET' && isPage(request)) {
    return unavailablePage(request, env, res)
  }
  // A write path opened as a page (an old link to sign-out) is the site's miss, not a bare 405.
  if (res === null || (res.status === 405 && isPage(request))) return serveMiss(request, env)
  return res
}

/** `/auth/session`'s answer with the player as the rooms name them (`./shared/people.ts`). */
async function sessionAs(res: Response, env: Env): Promise<Response> {
  if (!(await moveState(env.SHARED)).moved) return res
  const said = (await res.json()) as SessionAnswer
  return Response.json({ ...said, person: said.account }, { headers: res.headers })
}

/**
 * The export could not be gathered (a room or the database away): words the
 * player reads where the download was, not a 500 saved as a broken file.
 */
function exportFailed(error: unknown): Response {
  console.error('exporting an account failed', error)
  // 409, as a refused deletion answers: a 503 here would be read as sign-in being down.
  return Response.json(
    { errorMessage: buildAccountCopy('dataNotGathered') },
    { status: 409, headers: { 'cache-control': 'no-store' } }
  )
}

/** A navigation, not a script's fetch: it wants a page to read. */
function isPage(request: Request): boolean {
  return (request.headers.get('accept') ?? '').includes('text/html')
}

/**
 * Sign-in with no Discord client set, pressed by a reader: the site's own
 * page saying so (`/sign-in-unavailable`), still a 503 so a check of the
 * route reads the same as before.
 */
async function unavailablePage(request: Request, env: Env, plain: Response): Promise<Response> {
  const page = await env.ASSETS.fetch(
    new Request(new URL(SIGN_IN_UNAVAILABLE_PAGE, request.url), { method: 'GET' })
  )
  if (!page.ok) return plain
  const headers = new Headers(page.headers)
  headers.set('cache-control', 'no-store')
  return new Response(page.body, { status: 503, headers })
}

/** The built page `unavailablePage` answers with. */
const SIGN_IN_UNAVAILABLE_PAGE = '/sign-in-unavailable/'

const paused = () =>
  Response.json({ refusal: PAUSED }, { status: 503, headers: { 'cache-control': 'no-store' } })

/** `/__rooms/*`: the rooms answer for themselves. */
async function roomsRoute(
  asked: Request,
  env: Env,
  waitUntil?: (work: Promise<unknown>) => void
): Promise<Response> {
  const { pathname } = new URL(asked.url)
  if (pathname === ROOMS_HEALTH_PATH && asked.method === 'GET') return serveRoomsHealth()
  if (pathname === ACCOUNT_PATHS.floor) return serveAccount(asked, env)
  const gameId = gameOfSocketPath(pathname)
  const known =
    gameId !== null ||
    pathname === accountSocketPath() ||
    pathname === ROOMS_CALL_PATH ||
    isAccountPath(pathname)
  if (!known) return serveMiss(asked, env)
  const request = await arrived(asked)
  // No room is reached while people move to their account ids; sockets retry until it is over.
  if ((await moveState(env.SHARED)).paused) return paused()
  if (gameId !== null) return serveGameSocket(request, gameId, env)
  if (pathname === accountSocketPath()) return serveAccountSocket(request, env)
  if (pathname === ROOMS_CALL_PATH) return serveGameCall(request, env, undefined, waitUntil)
  return serveAccount(request, env)
}

/** Each route by its name in `WORKER_ROUTES`. */
export const SERVE: Record<WorkerRouteName, Serve> = {
  errors: (request, env) =>
    handleErrorReport(request, { app: 'web', limiter: env.ERROR_REPORT_LIMIT }),
  auth,
  app: async (request, env) => (await serveApp(request, env)) ?? serveMiss(request, env),
  rooms: roomsRoute,
  shared: (request, env) =>
    isSharedPath(new URL(request.url).pathname)
      ? serveShared(request, env)
      : serveMiss(request, env),
  photos: (request, env) =>
    isPhotosPath(new URL(request.url).pathname)
      ? servePhotos(request, env)
      : serveMiss(request, env),
  homebrew: (request, env) =>
    request.method === 'GET' ? serveHomebrew(new URL(request.url), env) : serveMiss(request, env),
  miss: serveMiss
}
