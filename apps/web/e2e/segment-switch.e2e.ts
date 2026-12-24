import {
  assignedUnit,
  assignPilotOnMechSheet,
  buildMech,
  buildPilot,
  openSheetFor
} from './_helpers'
import { expect, test } from './fixtures'

/**
 * The way between a pilot and its mech, at every width. A mech's sheet carries
 * the Pilot | Mech switch on the band: Mech marked (aria-current="page"), Pilot
 * a link to its sheet. A pilot's sheet has a Mech tab in place of the switch.
 * An unwired sheet never renders the switch.
 */
test.describe('wired sheet segment switch', () => {
  test.beforeEach(async ({ page }) => {
    await buildPilot(page, 'Wrench', 'Mara Vex')
    await buildMech(page, 'Stomper')
    await openSheetFor(page, 'Stomper')
    await assignPilotOnMechSheet(page, 'Mara Vex')
  })

  test('switches between wired sheets at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })

    const nav = page.getByRole('navigation', { name: /assigned sheets/i })
    await expect(nav).toBeVisible()

    // Active segment = the sheet being viewed: marked, and NOT a link.
    //
    // Not a class name: a restyle renames classes. The component test
    // (`sheet/__tests__/Sheet-topbar-segments.test.tsx`) derives the class from
    // `buttonVariants`, but an e2e cannot import that, so this asserts the two things that are actually
    // the contract and that no restyle can break: it is marked `aria-current`,
    // and it is not an anchor. "You cannot navigate to the page you are on" is
    // the behaviour; the fill colour is how it is drawn.
    const active = nav.locator('[aria-current="page"]')
    await expect(active).toHaveText('Mech')
    await expect(active).not.toHaveJSProperty('tagName', 'A')

    // Tapping the pilot segment navigates to the wired pilot's sheet.
    await nav.getByRole('link', { name: 'Pilot' }).click()
    await page.waitForURL(/\/build\/pilots\/(?!new)/, { timeout: 10_000 })

    // The address changes first; the switch is read once the pilot's sheet stands.
    await expect(page.getByRole('heading', { level: 1, name: /Wrench|Mara Vex/ })).toBeVisible()

    // The pilot's own way back is its Mech tab, which holds the mech's sheet.
    await expect(nav).toHaveCount(0)
    const pages = page.getByRole('navigation', { name: 'Sheet pages' }).first()
    await pages.getByRole('link', { name: 'Mech', exact: true }).click()
    await expect(page.getByRole('region', { name: '“Stomper” Mech' })).toBeVisible()
  })

  test('stands on the header on desktop too, on Related units as on every page', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })

    const nav = page.getByRole('navigation', { name: /assigned sheets/i })
    await expect(nav.getByRole('link', { name: 'Pilot' })).toBeVisible()
    await expect(assignedUnit(page, 'Mara Vex')).toBeVisible()
  })

  test('absent on unwired sheets at 390', async ({ page }) => {
    // Mara Vex and Stomper are wired to each other — use a fresh unwired mech.
    await buildMech(page, 'Loner')
    await openSheetFor(page, 'Loner')
    await page.setViewportSize({ width: 390, height: 844 })

    await expect(page.getByRole('navigation', { name: /assigned sheets/i })).toHaveCount(0)
  })
})
