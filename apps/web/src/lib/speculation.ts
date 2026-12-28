import { speculationRules } from 'kithtown/astro/head-tags'
import { APP_BASE, RETIRED_ROOTS, SITE_ROOTS } from './appBase'

const under = (root: string) => [root, `${root}/*`]

const NEVER = ['/api/*', '/auth/*', ...RETIRED_ROOTS.flatMap(under)]
const APP_PAGES = [APP_BASE, ...SITE_ROOTS].flatMap(under)

/**
 * Speculation Rules, browser-native and zero JS: a hovered reference link is
 * prerendered (static and edge-cached, so cheap), so the click lands on a page
 * that is already drawn. `islands.client.ts` holds a prerendered page's
 * background work until shown. The app's pages are only fetched: drawn, one
 * would sign in and open its connections for a link nobody pressed. The
 * Worker's API and sign-in answer each request they get, so never those.
 * Reference pages only: in the app its router fetches what a hovered link needs.
 */
export const SPECULATION_RULES = JSON.stringify(
  speculationRules({ exclude: NEVER, prefetchOnly: APP_PAGES })
)
