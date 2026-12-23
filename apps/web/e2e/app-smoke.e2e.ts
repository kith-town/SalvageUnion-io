import { openApp } from './_helpers'
import { expect, test } from './fixtures'

// Anonymous on purpose: this spec is about what a first-time visitor sees.
test.use({ account: 'anonymous' })

/**
 * Smoke test — proves the Playwright harness works against the dev server
 * and the app boots without crashing.
 *
 * A first-time visitor is signed out, and signed out the app is read-only
 * (ADR-034 as amended): `/` is the front door asking them to sign
 * in, with no create affordance. The populated roster and the build flows are
 * covered, signed in, by the other e2e specs in the nightly suite.
 */
test('the roster loads and asks a signed-out visitor to sign in', { tag: '@pr' }, async ({
  page
}) => {
  await openApp(page, '/')

  // App title is present
  await expect(page).toHaveTitle(/Training Bay/i)

  // The front door's chapter band and Start here, and nothing to build with
  // until they sign in (the header's control; a phone's is in the menu).
  await expect(page.getByRole('heading', { level: 1, name: /^Training Bay$/i })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Start here' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: /Build your first pilot|Create Pilot/i })
  ).toHaveCount(0)
})

test('a page still loading its app shows its own band, right under the bar', {
  tag: '@pr'
}, async ({ page }) => {
  // The shell alone: none of the app's scripts arrive.
  await page.route(/\/assets\/.*\.js$/, route => route.abort())
  for (const path of ['/build/pilots/a1', '/campaigns/a1']) {
    await page.goto(path)
    const band = page.locator('main[aria-busy] > .su-chapter-band')
    await expect(band, path).toBeVisible()
    const bar = await page.locator('.su-union-bar__row').boundingBox()
    const box = await band.boundingBox()
    expect(box?.y, path).toBeCloseTo((bar?.y ?? 0) + (bar?.height ?? 0), 0)
  }
})
