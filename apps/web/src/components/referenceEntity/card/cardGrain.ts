/**
 * The entity card's header GRAIN — the light speckle (ruleset §3.5)
 * on its two header fills (§5):
 *
 *   - `ink`   — ink speckle on a TONE header (things you have);
 *   - `paper` — paper flecks on an INK header (things you do).
 *
 * A self-contained SVG image of the `speckle` tokens, so it needs no
 * page-level `<defs>` (the reference site renders most cards to static HTML, and a card can
 * mount anywhere): each layer is a rect run through its `feTurbulence` filter,
 * and the image has no intrinsic size, so it fills whatever band it is the
 * background of. Grain, not shading — nothing interpolates between colours.
 *
 * On every brand-colour band, a Peek's and the Cockpit's too (R10); never on paper,
 * buttons or fields: `tokens/texture-placement` keeps the token
 * references out of those files.
 *
 * Every header band on a listing wears one, so the image is a stylesheet class
 * (`.su-grain--ink` / `.su-grain--paper` in `styles/partials/card-chrome.css`), not an inline
 * style (ADR-046, repeated elements): inline, its ~1.9 KB data URI on every
 * band was over a tenth of the reference site's HTML. The classes read `styles/grain/*.svg`,
 * which the bundler inlines into the built stylesheet once;
 * `__tests__/stylesheetParity.test.ts` draws them from the `speckle` tokens and
 * fails when one drifts.
 */

import type { speckle } from '../../../design/tokens'

export type CardGrain = keyof typeof speckle.grains

/** The class whose background layer a header band wears for `grain` (none when absent). */
export function grainClass(grain: CardGrain | undefined): string | undefined {
  return grain ? `su-grain--${grain}` : undefined
}
