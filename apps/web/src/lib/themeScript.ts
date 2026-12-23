/**
 * The light or dark look, set before the first paint: the kit's inline head
 * script (`kithtown/ui/theme-toggle`) for the header's button
 * (`components/unionBar/ThemeButton.tsx`), which reads the same key. It marks
 * `<html data-theme>`, which `styles/theme.css` draws the dark look from. The
 * build hashes it into the CSP.
 */

import { themeHeadScript } from 'kithtown/ui/theme-toggle'
import { THEME_KEY } from './themeKey'

export const THEME_SCRIPT = themeHeadScript({ storageKey: THEME_KEY })
