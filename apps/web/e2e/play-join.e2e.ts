import { openApp } from './_helpers'
import { copyStarter, createGame, joinByInvite, makeInviteLink, secondAccount } from './_table'
import { moveToGame } from './_trainingBay'
import { expect, test } from './fixtures'

/**
 * A Game from end to end: made and joined on the Games' pages, the pilot
 * brought in from Build (ADR-052 §3–§5):
 *
 *  1. The Mediator makes a Game on the Games hub (+ New Game) and lands on its
 *     page, `/campaigns/<id>`, and copies its invite link.
 *  2. A player, with a pilot already in their Builder, opens the link and joins:
 *     joining lands on the same Game's page.
 *  3. They move the pilot in from their Builder (its ⋯ menu's Move to a
 *     Game…, one press away on the header's Builder tab), and the Game's
 *     Party lists it.
 *  4. His name there opens his sheet, which names the Game.
 *  5. The Mediator edits his sheet, and his Change Log marks it Mediator edit.
 *  6. They mark him out today and roll for him, which the Campaign's Rolls say.
 *
 * Two accounts, so it SKIPS without the test sign-in seam (`fixtures.ts`); it
 * runs for real in ci.yml's `build-web`, on every PR, and in the nightly `e2e`
 * job.
 */

const GAME = 'The Glass Road'
const PILOT = 'Bonesaw'

test(
  'a Campaign: made, joined, a pilot moved in from Build, his sheet a link away',
  { tag: '@pr' },
  async ({ page, browser }, info) => {
    test.setTimeout(5 * 60_000)

    // --- 1. Create ---
    const gameId = await createGame(page, GAME)
    const token = await makeInviteLink(page)

    const player = await secondAccount(browser, info)
    try {
      // A pilot in the player's Builder: Bonesaw, copied from the Starter Set.
      await copyStarter(player.page, `pilot/starter-pilot-${PILOT.toLowerCase()}`, PILOT)

      // --- 2. Invite → join: joining lands on the Game's page ---
      expect(await joinByInvite(player.page, token)).toBe(gameId)
      await expect(player.page.getByRole('heading', { level: 1, name: GAME })).toBeVisible({
        timeout: 20_000
      })

      // --- 3. Move the pilot in from the Builder, in Build ---
      await openApp(player.page, '/')
      await expect(player.page.getByRole('heading', { level: 1, name: 'Builder' })).toBeVisible({
        timeout: 20_000
      })
      await moveToGame(player.page, PILOT, GAME)
      // His mech came with the copy and goes with him, still assigned: nothing to ask.
      await expect(
        player.page.getByText(`Moved ${PILOT} and Scrapper to ${GAME}.`).first()
      ).toBeVisible({
        timeout: 20_000
      })
      await openApp(player.page, `/campaigns/${gameId}?tab=party`)
      await expect(
        player.page
          .getByRole('region', { name: 'Party', exact: true })
          .getByRole('link', { name: PILOT })
      ).toBeVisible({ timeout: 20_000 })

      // --- 4. Party's link is his one sheet, and the sheet links back ---
      await player.page
        .getByRole('region', { name: 'Party', exact: true })
        .getByRole('link', { name: PILOT })
        .first()
        .click()
      await player.page.waitForURL(/\/build\/pilots\/[^/]+$/, { timeout: 20_000 })
      await expect(
        player.page.getByRole('link', { name: GAME, exact: true }).filter({ visible: true }).first()
      ).toHaveAttribute('href', new RegExp(`/campaigns/${gameId}`), { timeout: 20_000 })

      // --- 5. The Mediator edits it, and his Change Log says whose the change was ---
      await openApp(page, new URL(player.page.url()).pathname.replace(/^\/build/, ''))
      const banner = page.getByRole('note')
      await banner.getByRole('button', { name: 'Mediator edit' }).click({ timeout: 20_000 })
      await expect(page.getByRole('button', { name: 'Share this pilot' })).toHaveCount(0)
      await page.getByRole('button', { name: 'Add Scrap (3 slots)' }).click()
      await expect(page.getByText('Scrap', { exact: true }).first()).toBeVisible()
      await banner.getByRole('button', { name: 'Done' }).click()
      await expect(banner.getByRole('button', { name: 'Mediator edit' })).toBeVisible()
      // Any other page tells him so, in its header, which asks again after five minutes: as if they passed.
      const sheet = new URL(player.page.url()).pathname
      await player.page.evaluate(() => sessionStorage.removeItem('st-waiting'))
      await player.page.goto('/about/')
      await player.page.getByRole('button', { name: '1 waiting on you' }).click({ timeout: 20_000 })
      await expect(
        player.page.getByRole('link', { name: `Your Mediator edited ${PILOT}` })
      ).toHaveAttribute('href', sheet)
      await openApp(player.page, `${sheet.replace(/^\/build/, '')}?tab=log`)
      await expect(player.page.getByText('Mediator edit').first()).toBeVisible({ timeout: 20_000 })

      // --- 6. Rolls are his, until he is marked out: then the Campaign's Rolls say who made it ---
      const roll = page.getByRole('button', { name: 'Roll', exact: true })
      await banner.getByRole('button', { name: 'Mediator edit' }).click()
      const out = banner.getByRole('button', { name: 'Out today' })
      await expect(out).toHaveAttribute('aria-pressed', 'false')
      await expect(roll).toHaveCount(0)
      await out.click()
      await roll.click()
      await page.getByRole('button', { name: 'Core Mechanic' }).first().click()
      await expect(page.getByText(/on the Core Mechanic/).first()).toBeVisible({ timeout: 20_000 })
      await openApp(player.page, `/campaigns/${gameId}`)
      const rolls = player.page.getByRole('region', { name: 'Rolls' })
      await expect(rolls).toContainText(PILOT, { timeout: 20_000 })
      await expect(rolls).toContainText('Mediator')
    } finally {
      await player.context.close()
    }
  }
)
