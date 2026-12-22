import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { NATIVE_FETCH_GLOBALS } from '../../../test/env'
import { AUTH_PATHS } from '../../lib/auth/paths'
import { SHARED_PATH } from '../../lib/sharing/paths'
import { ACCOUNT_PATHS, accountSocketPath, ROOMS_CALL_PATH } from '../../rooms/routes'
import type { Env } from '../env'
import { testDb } from '../shared/__tests__/d1'
import { PAUSED } from '../shared/people'
import { worker } from './worker'

/** What the routes answer while people move to their account ids, and once they have. */

// The happy-dom preload's fetch classes drop `Cookie` and `Set-Cookie`; the
// Worker runs on the runtime's own, so this file does too.
const happyDom: Partial<typeof NATIVE_FETCH_GLOBALS> = {}
beforeAll(() => {
  for (const key of Object.keys(NATIVE_FETCH_GLOBALS) as (keyof typeof NATIVE_FETCH_GLOBALS)[])
    Object.assign(happyDom, { [key]: globalThis[key] })
  Object.assign(globalThis, NATIVE_FETCH_GLOBALS)
})
afterAll(() => {
  Object.assign(globalThis, happyDom)
})

const ORIGIN = 'https://salvageunion.io'
let SHARED: ReturnType<typeof testDb>
let env: Env

const set = (what: string) => SHARED.sqlite.exec(`update person_move set ${what}`)
const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    }),
    env
  )
const get = (path: string, headers: Record<string, string> = {}) =>
  worker.fetch(new Request(`${ORIGIN}${path}`, { headers }), env)

beforeEach(() => {
  SHARED = testDb()
  env = { SHARED, TEST_AUTH: 'true' } as unknown as Env
})

async function signedIn(): Promise<string> {
  const res = await post(AUTH_PATHS.testSignIn, {
    email: 'rosa@example.com',
    password: 'secret-1',
    flow: 'signUp'
  })
  const cookie = res.headers.getSetCookie().find(c => c.startsWith('su_session='))
  if (cookie === undefined) throw new Error(`no session: ${res.status}`)
  return cookie.split(';')[0] as string
}

describe('while saving is paused', () => {
  it('no room is reached, nothing shared is written, and no account is deleted', async () => {
    const cookie = await signedIn()
    set('paused = 1')
    for (const res of [
      await post(ROOMS_CALL_PATH, { name: 'games.listMine' }, { cookie }),
      await post(ACCOUNT_PATHS.profile, { displayName: 'Rosa' }, { cookie }),
      await get(ACCOUNT_PATHS.me, { cookie }),
      await get(accountSocketPath(), { cookie, upgrade: 'websocket' }),
      await post(`${SHARED_PATH}/homebrew/p-1/report`, { reason: 'x' }, { cookie })
    ]) {
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ refusal: PAUSED })
    }
    const deleted = await post(AUTH_PATHS.deleteAccount, {}, { cookie })
    expect(deleted.status).toBe(409)
    expect(await deleted.json()).toEqual({ errorMessage: PAUSED })
    // Reading what is shared, and which build is current, goes on.
    expect((await get(`${SHARED_PATH}/invites/NOPE`)).status).toBe(200)
    expect((await get(ACCOUNT_PATHS.floor)).status).toBe(200)
  })
})

describe('who the session says the rooms name the player', () => {
  it('is their account id once people have moved', async () => {
    const cookie = await signedIn()
    const before = (await (await get(AUTH_PATHS.session, { cookie })).json()) as {
      account: string
      person: string
    }
    expect(before.person).toStartWith('test:')
    set('moved = 1')
    const res = await get(AUTH_PATHS.session, { cookie })
    expect(await res.json()).toEqual({ ...before, person: before.account })
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await get(AUTH_PATHS.session)).status).toBe(401)
  })
})
