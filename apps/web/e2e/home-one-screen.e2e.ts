import { DESIGN_VIEWPORTS } from 'gates/lib/designViewports'
import { expect, test } from './fixtures'

/**
 * The home is never taller than one screen (Jrvs): the show takes what the
 * Union bar and the footer leave, and the footer sits at the foot of the
 * screen, in the flow, never fixed. Held at both design widths, signed out.
 */

test.use({ account: 'anonymous' })

for (const [name, viewport] of Object.entries(DESIGN_VIEWPORTS)) {
  test(`the home fits one screen at ${name} width`, { tag: '@pr' }, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('/', { waitUntil: 'networkidle' })
    const { height, footerBottom, footerPosition } = await page.evaluate(() => {
      const footer = document.querySelector('footer')
      return {
        height: document.documentElement.scrollHeight,
        footerBottom: footer ? Math.round(footer.getBoundingClientRect().bottom) : -1,
        footerPosition: footer ? getComputedStyle(footer).position : ''
      }
    })
    expect(height, 'the home scrolls').toBeLessThanOrEqual(viewport.height)
    expect(footerBottom, 'the footer is not at the foot of the screen').toBe(viewport.height)
    expect(footerPosition).not.toBe('fixed')
  })
}
