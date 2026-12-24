import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test'
import { invitePath } from 'game-domain/entityKinds'
import { openApp } from './_helpers'
import { requireSeam, seamIsPresent, signInFresh } from './fixtures'

/**
 * Running a table needs two people: the Mediator (the spec's own `page`,
 * signed in by `fixtures.ts`) and a second account in a context of its own.
 * These are the steps the Games' specs share.
 */

/** A Starter Set build copied to the Training Bay, the seed's own step (`gates/lib/appPage.ts`). */
export { copyStarter } from 'gates/lib/appPage'
/**
 * "+ New Game" and the invite link: the seeded account's own steps
 * (`gates/lib/seedAccount.ts`), so a change to either is made once.
 */
export { createGame, makeInviteLink } from 'gates/lib/seedAccount'

/** A second, freshly signed-up account in its own browser context. */
export async function secondAccount(
  browser: Browser,
  testInfo: TestInfo
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  await openApp(page, '/')
  requireSeam(await seamIsPresent(page), testInfo)
  await signInFresh(page)
  return { context, page }
}

/**
 * Open an invite link by its token and join: joining lands on the Game's own
 * page, `/campaigns/<id>`. Resolves to the Game's id.
 */
export async function joinByInvite(page: Page, token: string): Promise<string> {
  await openApp(page, invitePath(token))
  await page.getByRole('button', { name: 'Join this Campaign' }).click()
  await page.waitForURL(/\/campaigns\/[^/]+$/, { timeout: 20_000 })
  const id = new URL(page.url()).pathname.split('/').pop()
  if (!id) throw new Error(`No Campaign id in ${page.url()}`)
  return id
}
