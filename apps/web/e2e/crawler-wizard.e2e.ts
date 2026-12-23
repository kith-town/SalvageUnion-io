import {
  addThroughPicker,
  advanceUntilVisible,
  buildCrawler,
  fillIdentity,
  openSheetFor,
  openWizard,
  pickByName,
  waitForReady
} from './_helpers'
import { expect, test } from './fixtures'

/**
 * The crawler wizard (`/crawlers/new`), one file per wizard: the build end to
 * end and its edit on the live sheet; its gates are unit-tested in
 * CrawlerWizard.test.tsx.
 */

/**
 * Crawler build — steps through the crawler wizard and submits, then arms the
 * created crawler from its live sheet.
 *
 * The wizard is Crawler Type → Statistics → Armament Bay → Crew → Name →
 * Review. Its name is a live, labelled `Crawler Name` input.
 *
 * Tech level is fixed at TL1 on create; bays are not chosen — every crawler
 * seeds the full SRD bay set on creation.
 */
test('build a crawler from scratch', async ({ page }) => {
  await openWizard(page, 'crawlers')

  // Crawler Type — one entity card per type. Three steps gate (type, a
  // weapon, a name); the rest are informational, so each is reached by its
  // own content rather than by counting Next clicks.
  await pickByName(page, 'Battle')

  // Armament Bay — gated until the bay holds a weapon. The offered weapons
  // depend on the crawler's tech level, so take the first on offer instead of
  // naming one.
  await advanceUntilVisible(page, page.getByRole('heading', { name: /Arm the Armament Bay/i }))
  // A line's tap only shows its card: its count's + mounts it.
  const weapon = page.getByRole('button', { name: /^Increase .+ count$/ }).first()
  await expect(weapon).toBeVisible()
  await weapon.click()

  // Name.
  const nameEditor = page.getByLabel(/^crawler name/i)
  await advanceUntilVisible(page, nameEditor)
  await fillIdentity(page, 'crawler name', 'Iron Wagon')

  const createCrawler = page.getByRole('button', { name: /Create Crawler/i })
  await advanceUntilVisible(page, createCrawler)
  await createCrawler.click()
  // A finished build opens its new sheet.
  await page.waitForURL(/\/build\/crawlers\/(?!new)/, { timeout: 15_000 })
  await waitForReady(page)
  await expect(page.getByText('Iron Wagon').first()).toBeVisible({
    timeout: 15_000
  })
})

/**
 * Crawler edit round-trip. The live sheet is the Free Edit surface (ADR-021):
 * you edit in place. What matters is that the crawler can be changed after
 * creation and that the change persists.
 */
test('arm a crawler further from its live sheet', async ({ page }) => {
  await buildCrawler(page, 'Iron Wagon')
  await openSheetFor(page, 'Iron Wagon')

  // Each bay carries a verb rather than a generic add (BAY_FUNCTIONS in
  // CrawlerSheetItems: Dock / Craft / Heal / Mount…), so the Armament Bay's
  // control is 'Mount weapon': that verb IS "open the weapons picker".
  await addThroughPicker(page, /^Mount weapon$/i, 'Chainsaw Arm')

  // The bay's new weapon is the write-through's visible effect, and it
  // survives a reload (the server, same record — no duplicate crawler).
  await expect(page.getByText('Chainsaw Arm').first()).toBeVisible({ timeout: 15_000 })

  await page.reload()
  await waitForReady(page)
  await expect(page.getByText('Chainsaw Arm').first()).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Iron Wagon').first()).toBeVisible({ timeout: 15_000 })
})
