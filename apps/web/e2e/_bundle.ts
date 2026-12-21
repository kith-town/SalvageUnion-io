import type { Page } from '@playwright/test'
import type { BundleTotals } from 'kithtown/gates/playwright'
import { bundleTotals } from 'kithtown/gates/playwright'

/**
 * Where the build puts its chunks: `build.assets` in astro.config.ts. If the
 * two drift, the kit's `bundleTotals` matches nothing and every "never loads"
 * check passes on zero; the reference spec's zero-chunk test guards that.
 */
const ASSETS = '/assets/'

/** Every `/assets/*.js` chunk the page has requested so far (the kit's `bundleTotals`). */
export function jsChunkTotals(page: Page): Promise<BundleTotals> {
  return bundleTotals(page, { prefix: ASSETS })
}

/** Navigate, let the network settle, then total the JS the load pulled in. */
export async function captureJsTotals(
  page: Page,
  navigate: () => Promise<unknown>
): Promise<BundleTotals> {
  await navigate()
  await page.waitForLoadState('networkidle')
  return await jsChunkTotals(page)
}
