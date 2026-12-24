import type { Page } from '@playwright/test'
import type { Finding } from './_findings'

/**
 * Hard rule R10, "A surface sets its texture once" (ruleset §1.3, §3.5.1; EDL
 * E13), on the rendered page: Manage (the Training Bay, the Games hub, a
 * Game's page, the invite screen) is paper under its area's band, and the band
 * keeps its speckle (`ChapterBand`'s `[data-band-grain]`, which its cut-out
 * paints).
 */

/** Manage's band: present, and speckled; or a `band` finding for what is wrong with it. */
export async function findBand(page: Page): Promise<Finding[]> {
  const band = page.locator('.su-chapter-band').first()
  if ((await band.count()) === 0) return [{ rule: 'band', detail: 'no ChapterBand' }]
  if ((await band.getAttribute('data-band-grain')) !== null) return []
  const name = (await band.innerText()).trim().slice(0, 40)
  return [{ rule: 'band', detail: `the band "${name}" is flat` }]
}
