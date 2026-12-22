import { expectCorpusClean } from './_designRoutes'
import { corpusRoutes, SITE_PAGES } from './_designTable'
import { findNeedlessScroll } from './_needlessScroll'
import { test } from './fixtures'

/**
 * No needless scrolling (Jrvs, `_needlessScroll.ts`) on every signed-out page
 * type, at page and phone widths: the reference corpus, in halves so they run
 * side by side, and the site's own pages (`SITE_PAGES`). Every signed-in
 * context is `design-walk.e2e.ts`'s; the home, never taller than one screen,
 * is `home-one-screen.e2e.ts`'s too. There is no allowlist.
 */

test.use({ account: 'anonymous' })
test.describe.configure({ retries: 0, mode: 'parallel' })

const corpus = corpusRoutes()
const half = Math.ceil(corpus.length / 2)

const WALKS = [
  { name: "the site's own pages scroll", routes: SITE_PAGES, tag: ['@pr'] },
  { name: 'the first half of the reference corpus scrolls', routes: corpus.slice(0, half) },
  { name: 'the second half of the reference corpus scrolls', routes: corpus.slice(half) }
]

for (const { name, routes, tag = [] } of WALKS) {
  test(`${name} only when the content demands it`, { tag }, async ({ page }) => {
    test.setTimeout(10 * 60_000)
    await expectCorpusClean(page, 'needless-scroll', () => findNeedlessScroll(page), {
      routes,
      message: 'a page that scrolls for no content, or a footer off the foot of the screen'
    })
  })
}
