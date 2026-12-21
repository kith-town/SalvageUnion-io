import {
  assignedUnit,
  assignPilotOnMechSheet,
  buildMech,
  buildPilot,
  openSheetFor
} from './_helpers'
import { expect, test } from './fixtures'

/**
 * Mobile segment switch — at the 390 endpoint a
 * wired sheet stitches a segmented Pilot/Mech/Crawler switch into the sticky
 * top bar: one flex-1 sm btn per wired counterpart, the viewed kind active
 * (rust fill, aria-current="page"), the others navigating to their sheets.
 *
 * Desktop keeps the rail chips and hides the switch; unwired sheets never
 * render it at any width.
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

    // The switch follows: Pilot is now active, Mech is the link back.
    const pilotNav = page.getByRole('navigation', { name: /assigned sheets/i })
    await expect(pilotNav.locator('[aria-current="page"]')).toHaveText('Pilot')
    await expect(pilotNav.getByRole('link', { name: 'Mech' })).toBeVisible()
  })

  test('hidden on desktop (rail chips serve navigation)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })

    await expect(page.getByRole('navigation', { name: /assigned sheets/i })).toBeHidden()
    // The relation chip in Related units remains the desktop navigation affordance.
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
