import { buildMech, buildPilot } from './_helpers'
import {
  axeViolations,
  board,
  expectNoPageScroll,
  openPlay,
  pilotPlayPath,
  situation
} from './_play'
import { expect, test } from './fixtures'

/**
 * Solo Play (play.md §3, §6):
 * a pilot and a mech on the shelf, played without a Game, through each
 * Situation — On foot, Boarded, and a Downtime the player runs themselves.
 *
 * In every state the page never scrolls at the Play viewports (the columns
 * in a 1440 × 900 and a 1024 × 700 window, the tabs on a 390 × 844 phone),
 * and axe finds nothing wide or on the phone.
 *
 * Skips without the test sign-in seam, like every signed-in spec
 * (`fixtures.ts`); ci.yml's `build-web` carries the seam and runs it on every
 * PR, and the nightly `e2e` job again.
 */

test('solo: On foot, Boarded and Downtime fit and pass axe', { tag: '@pr' }, async ({ page }) => {
  test.setTimeout(10 * 60_000)
  const a11y: string[] = []
  await buildPilot(page, 'Rook', 'Rook Hale')
  await buildMech(page, 'Ironclad')

  // A pilot in no Game plays from its own Play mode (ADR-066).
  await openPlay(page, await pilotPlayPath(page, 'Rook Hale'))
  const bar = page.locator('.su-play-root header')
  await expect(bar.getByRole('heading', { name: /Rook Hale/ })).toBeVisible()

  // --- On foot ---
  await expect(situation(page).getByRole('button', { name: 'On foot' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expectNoPageScroll(page, 'solo, On foot')
  a11y.push(...(await axeViolations(page, 'solo, On foot')))

  // --- Boarded ---
  await board(page, 'Ironclad')
  await expectNoPageScroll(page, 'solo, Boarded')
  a11y.push(...(await axeViolations(page, 'solo, Boarded')))

  // --- Downtime: the player's own, run by them ---
  await situation(page).getByRole('button', { name: 'Downtime', exact: true }).click()
  await expect(page.getByRole('heading', { name: /^Downtime · Step 1 of \d+$/ })).toBeVisible({
    timeout: 15_000
  })
  await expect(page.getByText('You run it')).toBeVisible()
  await page.getByRole('button', { name: 'Next: Step 2' }).click()
  await expect(page.getByRole('heading', { name: /^Downtime · Step 2 of \d+$/ })).toBeVisible({
    timeout: 15_000
  })
  await expectNoPageScroll(page, 'solo, Downtime')
  a11y.push(...(await axeViolations(page, 'solo, Downtime')))

  // Leaving a running Downtime ends it, behind a confirm.
  await situation(page).getByRole('button', { name: 'On foot' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'End Downtime' }).click()
  await expect(situation(page).getByRole('button', { name: 'On foot' })).toHaveAttribute(
    'aria-pressed',
    'true',
    { timeout: 15_000 }
  )

  expect(a11y, 'accessibility violations on the solo Play screen').toEqual([])
})
