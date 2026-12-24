import type { Locator } from '@playwright/test'
import { DESIGN_VIEWPORTS } from 'gates/lib/designViewports'
import { at } from './_base'
import { describeMismatch, findSiblingMismatches } from './_siblingHeights'
import { expect, test } from './fixtures'

/**
 * The sibling-height law (ruleset §4.7) on the Union bar: no line
 * of controls whose heights differ. A failure names the page, the line and
 * every control on it with its height; give the odd one the line's Size
 * (`styles/sizing.ts`), never a height of its own. The signed-out reference
 * corpus is `corpus-walk.e2e.ts`'s; every signed-in context (`designRoutes`,
 * R12's whole-page pass and touch menus) `design-walk.e2e.ts`'s.
 */

test.describe.configure({ retries: 0 })

/** Each drawn element in `within` matching `selector`: its height and its name. */
function heightsOf(within: Locator, selector: string): Promise<{ height: number; text: string }[]> {
  return within.evaluate(
    (root, sel) =>
      [...root.querySelectorAll(sel)]
        .filter(el => el.getBoundingClientRect().height > 0)
        .map(el => {
          const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)
          return { height: Math.round(el.getBoundingClientRect().height), text }
        }),
    selector
  )
}

test.describe('signed out', { tag: '@pr' }, () => {
  test.use({ account: 'anonymous' })

  /**
   * The Union bar in each of the app's areas (ruleset §3.11, §4.7): Reference |
   * Training Bay | Games stays one switch at one Size, with no second nav
   * (ADR-066), and every control on the bar shares the switch's height. The
   * bar's tabs are links the page scan does not count as controls, so the bar
   * is held whole here, and each route is checked to wear its area: the
   * Training Bay on its front door and Patterns, Games on the hub.
   */
  const BAR_ROUTES = [
    { path: at('/'), mode: 'build' },
    { path: at('/patterns/'), mode: 'build' },
    { path: at('/campaigns/'), mode: 'play' }
  ] as const

  test('the Union bar holds one height in Build and in Campaigns', async ({ page }) => {
    const failures: string[] = []
    for (const viewport of Object.values(DESIGN_VIEWPORTS)) {
      const { width } = viewport
      await page.setViewportSize(viewport)
      for (const { path, mode } of BAR_ROUTES) {
        await page.goto(path, { waitUntil: 'networkidle' })
        const bar = page.locator('.su-union-bar')
        await expect(bar, `${path}: the bar wears its mode`).toHaveAttribute('data-mode', mode)
        await expect(
          bar.locator('.su-union-bar__tab[aria-current]'),
          `${path}: its mode's tab is current`
        ).toHaveAttribute('data-tool', mode)
        await expect(bar.locator('.su-union-bar__nav'), `${path}: no second nav`).toHaveCount(0)
        const heights = await heightsOf(
          bar,
          '.su-union-bar__tab, .su-search-field, .su-btn, .su-union-bar__buy, .su-nav-drawer__trigger'
        )
        expect(heights.length, `${path} at ${width}px: nothing measured`).toBeGreaterThan(3)
        if (new Set(heights.map(c => c.height)).size > 1) {
          const controls = heights.map(c => `${c.height}px "${c.text}"`).join(', ')
          failures.push(`${path} at ${width}px, the Union bar: ${controls}`)
        }
        for (const m of await findSiblingMismatches(page, '.su-union-bar'))
          failures.push(`${path} at ${width}px, ${describeMismatch(m)}`)
      }
    }
    expect(failures, 'Union bar controls at different heights').toEqual([])
  })
})
