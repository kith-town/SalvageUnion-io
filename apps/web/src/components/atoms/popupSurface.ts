import type { CSSProperties } from 'react'
import { borderWidth, color, radius, shadow, space, themed } from '../../design/tokens'

/**
 * The one surface every floating panel stands on, in its two grounds.
 *
 * - `paper` — a paper panel on a 2px ink frame, lifted by the lift: `PopoverPanel`'s default chrome (and its CSS
 *   twins, the menus' panel in `styles/partials/menu.css` and the account menu's in `containers.css`), the search
 *   dropdown (`SearchIsland`) and the phone's search sheet (`MobileSearchDialog`).
 * - `ink` — paper on ink, lifted the same: the two hover
 *   surfaces (`StatProvenance`, through `INK_POPUP`; `Tooltip`'s twin in CSS is
 *   `styles/partials/tooltip.css`).
 *
 * Surface only: background, frame, radius, the one lift (`shadow.lift`, chrome K4)
 * and text colour. Each
 * popup spreads it and adds its own size, padding and layout; its stacking is
 * a `layer` token on its positioner.
 */
export const POPUP_SURFACE = {
  paper: {
    backgroundColor: themed.surface,
    borderColor: themed.ink,
    borderRadius: radius.card,
    borderStyle: 'solid',
    borderWidth: borderWidth.pill,
    boxShadow: shadow.lift,
    color: themed.ink
  },
  ink: {
    backgroundColor: themed.stamp,
    borderRadius: radius.card,
    boxShadow: shadow.lift,
    color: color.paper
  }
} as const satisfies Record<'paper' | 'ink', CSSProperties>

/**
 * The ink popup of `StatProvenance` (its CSS twin, the Tooltip's, is
 * `styles/partials/tooltip.css`): the ink surface with its inline padding. Each spreads it and adds its own size,
 * type and vertical padding; its layer is on its positioner.
 */
export const INK_POPUP = {
  ...POPUP_SURFACE.ink,
  paddingInline: space[12]
} satisfies CSSProperties
