import { createElement } from 'react'
import { THEME_KEY } from '../../lib/themeKey'

/**
 * The bar's light and dark button: the kit's `st-theme-toggle`, which steps
 * through Light, Dark and System (System until chosen) and keeps the choice in
 * this browser. The bar draws it twice, on a desktop's row and in the phone's
 * cluster, one shown at a time; the two answer each other. Served as an empty
 * element holding its room; each side's script loads it (`runtime/themeKit.ts`).
 */
export function ThemeButton() {
  return createElement('st-theme-toggle', {
    class: 'su-union-bar__theme',
    'storage-key': THEME_KEY
  })
}
