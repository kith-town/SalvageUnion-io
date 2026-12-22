import { describe, expect, test } from 'bun:test'
import { landOn } from './landOn'

/**
 * `/settings` became `/account`, the address every Kith.town site gives it.
 * The old one must keep working (bookmarks, old links, the Discord bot's old
 * replies), so it redirects, through the real generated route tree rather
 * than a hand-built copy of it.
 *
 * `router.load()` resolves matches and runs every `beforeLoad` without
 * rendering, which is all a redirect needs and keeps the app shell (sync,
 * the reference-data gate) out of this test.
 */

describe('/settings', () => {
  test('redirects to /account', async () => {
    expect(await landOn('/settings')).toBe('/account')
  })

  test('/account itself stays put', async () => {
    expect(await landOn('/account')).toBe('/account')
  })
})
