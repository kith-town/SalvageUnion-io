/**
 * Ahead of a page's stylesheet and scripts: reloads the page when one of them fails while it
 * first loads, as it can in the seconds a deploy takes to reach everywhere (the kit's
 * `firstLoadHeadScript`). The build hashes it into the CSP with the look's (`themeScript.ts`).
 */
import { firstLoadHeadScript } from 'kithtown/worker/errors/browser'

export const FIRST_LOAD_SCRIPT = `${firstLoadHeadScript()};`
