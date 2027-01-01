import { describe, expect, test } from 'bun:test'
import { CampaignRefusal } from 'kithtown/kith/worker'
import { KITH_WORDS } from '../kithWords'
import { GM, world } from './kithed'

/** Nobody starts a Campaign here without Kith.town (kith.md §12): the refusals in this site's words. */

const refused = (why: string) => ({ refused: why })

function started() {
  const w = world()
  const games = () => w.db.sqlite.query('select game_id from games').all()
  return { ...w, games }
}

/** Signed in with Discord, their account not linked yet. */
function unlinked() {
  const w = started()
  w.db.sqlite.exec('delete from kith_members')
  return w
}

const failing = (status: number, code: string) => async () =>
  Response.json({ error: { code, message: 'No.' } }, { status })

describe('starting a Campaign', () => {
  test('needs their account linked, once; looking links nothing', async () => {
    const { ask, games } = unlinked()
    expect(await ask(GM, 'kith.start', {})).toMatchObject({ linked: false, away: false })
    expect(await ask(GM, 'games.create', { name: 'Salt' })).toEqual(refused(KITH_WORDS.linkFirst))
    expect(games()).toEqual([])
    expect(await ask(GM, 'kith.start', { link: true })).toMatchObject({ linked: true })
    expect(await ask(GM, 'games.create', { name: 'Salt' })).toEqual(expect.any(String))
  })

  test('waits while Kith.town is away, and a press then links nobody', async () => {
    const { ask, kith, games } = unlinked()
    kith.state.up = false
    expect(await ask(GM, 'kith.start', { link: true })).toEqual({
      linked: false,
      away: true,
      tables: []
    })
    kith.state.up = true
    await ask(GM, 'kith.start', { link: true })
    kith.state.up = false
    expect(await ask(GM, 'games.create', { name: 'Salt' })).toEqual(refused(KITH_WORDS.startAway))
    expect(games()).toEqual([])
  })

  test('is refused to an account Kith.town doesn’t have', async () => {
    const { ask, kith, games } = unlinked()
    kith.binding.fetch = failing(403, 'forbidden')
    expect(await ask(GM, 'kith.start', { link: true })).toEqual(refused(KITH_WORDS.noAccount))
    expect(games()).toEqual([])
  })

  test('on a campaign that isn’t free, or that Kith.town stumbles on, makes nothing', async () => {
    const { ask, kith, games } = started()
    expect(await ask(GM, 'games.create', { name: 'Salt', campaignId: 'nope' })).toEqual(
      refused(new CampaignRefusal('notFree').message)
    )
    const { fetch } = kith.binding
    kith.binding.fetch = async request =>
      request.method === 'POST' ? failing(503, 'internal')() : fetch(request)
    expect(await ask(GM, 'games.create', { name: 'Salt', campaignId: 'c1' })).toEqual(
      refused(new CampaignRefusal('startUnsure').message)
    )
    expect(games()).toEqual([])
  })
})
