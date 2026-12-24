import { DESIGN_VIEWPORTS } from 'gates/lib/designViewports'
import { corpusRoutes } from './_designTable'
import { findSearchWidths } from './_searchWidth'
import { expect, test } from './fixtures'

/**
 * The header's search is a button on a phone, and the sheet it opens holds a
 * field as wide as its line (`_searchWidth.ts`). An SRD listing's rail is `corpus-walk.e2e.ts`'s.
 */

test.use({ account: 'anonymous' })

for (const viewport of [DESIGN_VIEWPORTS.phone, { width: 600, height: 900 }]) {
  test(`the header's search spans its line at ${viewport.width}px`, { tag: '@pr' }, async ({
    page
  }) => {
    await page.setViewportSize(viewport)
    await page.goto(corpusRoutes('search')[0]?.path ?? '/chassis/', { waitUntil: 'networkidle' })
    const bar = page.locator('.su-union-bar')
    await expect(bar.getByRole('combobox', { name: /search the reference/i })).toBeHidden()
    await bar.locator('.su-mobile-search__trigger').click()
    await expect(
      page.getByRole('dialog').getByRole('combobox', { name: /search the reference/i })
    ).toBeVisible()
    expect(await findSearchWidths(page), 'the header search narrower than its line').toEqual([])
  })
}
