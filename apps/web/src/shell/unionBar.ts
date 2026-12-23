/**
 * The Union bar as the app's shell serves it: the one `UnionBar`
 * (`components/unionBar/UnionBar.tsx`) on the app's side, rendered once at
 * build time, so the bar is in the document before any JavaScript runs, as
 * the reference pages' is.
 *
 * It is rendered on the Training Bay's front door. One shell answers every
 * route, so whoever serves it marks it for the route it is served on before it
 * leaves (`markUnionRoute`, `worker/shellMeta.ts`: the Worker and the dev
 * server): the right tab from the first paint, never fixed up after boot.
 *
 * The bar is static. What in it is live, the search, the account
 *  and the phone's drawer, the app renders into the empty slots below through
 * portals (`components/shared/UnionBarSlots.tsx`; the slot names: `./unionSlots`). Each slot is a
 * `display: contents` box, so an empty one takes no room and a filled one lays
 * out as the bar's own children would. The build stands a picture of each in
 * its slot (`astro/build/barHolds.tsx`), in a box of its own that
 * `UnionBarSlots` takes away as it fills it; the dev server's slots are empty.
 *
 * Its links are plain anchors under the base (`/build/…`); the app routes a
 * click on one in place and moves the current tab as it routes.
 */

import type { ReactNode } from 'react'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SkipLink } from '../components/atoms/SkipLink'
import { UnionBar } from '../components/unionBar/UnionBar'
import type { UnionMode } from '../lib/barLinks'
import type { UnionSlot } from './unionSlots'
import { SLOT_HOLD_ATTRIBUTE } from './unionSlots'

const CONTENTS = { display: 'contents' }

const slot = (name: UnionSlot, hold: ReactNode) =>
  createElement(
    'div',
    { 'data-union-slot': name, style: CONTENTS },
    hold && createElement('div', { [SLOT_HOLD_ATTRIBUTE]: '', inert: true, style: CONTENTS }, hold)
  )

/**
 * The skip link and the bar, ahead of the app's root: on
 * Build's front door unless told where (a test renders each route's).
 */
export function renderUnionBar(
  mode: UnionMode = 'build',
  holds: Partial<Record<UnionSlot, ReactNode>> = {}
): string {
  return renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      // The skip link the reference layout draws too: the first focusable thing on the page.
      createElement(SkipLink),
      createElement(UnionBar, {
        product: mode,
        landing: true,
        search: slot('search', holds.search),
        actions: slot('actions', holds.actions),
        mobile: slot('mobile', holds.mobile)
      })
    )
  )
}
