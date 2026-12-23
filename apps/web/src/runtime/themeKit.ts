/**
 * themeKit — the kit's light and dark button (`kithtown/ui/theme-toggle`),
 * for both pages that draw the Union bar: one step removed from the page
 * script, as `installKit` is. Its place in the bar is held until it draws; one
 * that cannot load leaves the page in the look the head script chose.
 */

import { THEME_KEY } from '../lib/themeKey'

export function themeKit(): Promise<unknown> {
  // A page the browser kept whole for Back misses a choice made since. The kit
  // reads the choice again when another tab changes it, so it is told as if one had.
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY }))
  })
  return import('kithtown/ui/theme-toggle').catch(() => undefined)
}
