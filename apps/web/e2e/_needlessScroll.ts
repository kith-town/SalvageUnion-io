import type { Page } from '@playwright/test'
import { needlessScroll } from 'kithtown/gates/playwright'
import type { Finding } from './_findings'
import { fromFaults } from './_findings'

/**
 * No needless scrolling (Jrvs, AGENTS.md): a page scrolls only when its content
 * demands it, and on a short page the footer stands at the foot of the screen,
 * in the flow, never fixed. The measure is the kit's (`kithtown/gates/playwright`).
 */

/** How long a finding must stand to be one, in ms. */
const STANDS = 3000

/**
 * The findings that stand: a page may still be drawing a section when it is at rest (an
 * NPC's sheet in Edit mounts its columns a beat late), so one with a finding is read
 * again until it has none or `STANDS` have passed.
 */
export async function findNeedlessScroll(page: Page): Promise<Finding[]> {
  const deadline = Date.now() + STANDS
  let found = await needlessScroll(page)
  while (found.length > 0 && Date.now() < deadline) {
    await page.waitForTimeout(250)
    found = await needlessScroll(page)
  }
  return fromFaults(found, 'needless-scroll')
}
