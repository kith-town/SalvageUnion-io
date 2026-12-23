import type { Page } from '@playwright/test'
import { DESIGN_VIEWPORTS } from 'gates/lib/designViewports'
import { expect, test } from './fixtures'

/**
 * A page loads in one piece: on a slow line nothing drawn moves as the rest
 * of it arrives (`Together`, the bar's stand-ins, the sized stand-in fonts).
 * Counted as the browser counts it (layout shift); 0.02 is a line of text.
 */

const MOST = 0.02

/** Every read, script and face comes late, each by its own wait, so parts land one by one. */
async function slowly(page: Page): Promise<void> {
  let asked = 0
  await page.route(/\/__rooms\/|\/auth\/|\.woff2|\.js(\?|$)/, async route => {
    const url = route.request().url()
    const wait = /__rooms|auth/.test(url) ? 200 + (asked++ % 4) * 120 : 120
    await new Promise(resolve => setTimeout(resolve, wait))
    await route.continue().catch(() => undefined)
  })
  await page.addInitScript(() => {
    const seen: string[] = []
    let moved = 0
    new PerformanceObserver(list => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number
        hadRecentInput: boolean
        sources: { node: Node | null }[]
      })[]) {
        if (entry.hadRecentInput) continue
        moved += entry.value
        const what = entry.sources.map(({ node }) =>
          node instanceof Element ? `${node.tagName}.${node.className}` : '?'
        )
        seen.push(`${entry.value.toFixed(3)} ${what.join(', ')}`)
      }
      Object.assign(window, { moved: { moved, seen } })
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

async function expectStill(page: Page, path: string): Promise<void> {
  await slowly(page)
  await page.goto(path)
  await expect(page.locator('.su-footer')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-held], main[aria-busy="true"]')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  const { moved, seen } = await page.evaluate(
    () =>
      (window as unknown as { moved?: { moved: number; seen: string[] } }).moved ?? {
        moved: 0,
        seen: []
      }
  )
  expect(moved, seen.join('\n')).toBeLessThanOrEqual(MOST)
}

for (const [name, viewport] of Object.entries(DESIGN_VIEWPORTS)) {
  test.describe(`signed out, ${name}`, () => {
    test.use({ account: 'anonymous', viewport })
    for (const path of ['/about/', '/no-such-page/', '/build/', '/build/starter', '/campaigns/']) {
      test(`${path} holds still as it loads`, { tag: '@pr' }, ({ page }) => expectStill(page, path))
    }
  })
  test.describe(`signed in, ${name}`, () => {
    test.use({ viewport })
    for (const path of ['/build/', '/campaigns/', '/account/']) {
      test(`${path} holds still as it loads`, { tag: '@pr' }, ({ page }) => expectStill(page, path))
    }
  })
}
