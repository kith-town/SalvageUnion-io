/**
 * Signed-out views: what a screen shows a visitor with no account (the
 * Roster's front door, the NPC designer's sign-in panel), and what each needs
 * of the reference data, so that a first visit paints it without waiting for
 * the whole dataset.
 *
 * Signed out, a screen shows its view at once while the session settles when
 * this browser remembers no account (`readAccountHint`): it is almost always
 * what they will see. The build draws every view into the app's shell
 * (`astro/build/signedOutViews.tsx`), the shell's head script marks the one
 * the document opens on (`SIGNED_OUT_VIEW_ATTRIBUTE`), and the app's first
 * render replaces it with the live one (`main.tsx`).
 */

import { readAccountHint } from '../../lib/accountHint'
import { browserStorage } from '../../lib/accountState'
import { routeInApp } from '../../lib/appBase'
import { storedSessionAccount } from '../../lib/auth/storedSession'
import type { SchemaList } from '../../lib/useGameData'
import type { SyncStatus } from '../../replica/sync'

/**
 * Each route with a signed-out view, and the schemas that view reads. The front door
 * itself reads none (`frontDoorData.test.ts`), but the line for a draft kept in
 * this browser names its class, chassis or crawler type.
 */
export const SIGNED_OUT_VIEWS = {
  '/': ['chassis', 'classes', 'crawlers'],
  '/npcs/new': []
} as const satisfies Record<string, readonly string[]>

export type SignedOutViewRoute = keyof typeof SIGNED_OUT_VIEWS

const isViewRoute = (route: string | null): route is SignedOutViewRoute =>
  route !== null && Object.hasOwn(SIGNED_OUT_VIEWS, route)

/** Whether a screen with a signed-out view shows it, for this connection. */
export function showsSignedOutView(status: SyncStatus, storage = browserStorage()): boolean {
  return status === 'signedOut' || (status === 'syncing' && readAccountHint(storage) === null)
}

/**
 * What the root holds the app's route (`route`) for (`GameDataReady`): its
 * signed-out view's schemas, else the whole dataset. A screen with such a view
 * waits for the rest itself when it shows anything else (`Roster`,
 * `NewEntityScreen`).
 */
export function routeSchemas(route: string): SchemaList {
  return isViewRoute(route) ? [...SIGNED_OUT_VIEWS[route]] : 'all'
}

/**
 * The signed-out view a document at `pathname` (a site path) opens on: its
 * route's, when it has one and this browser remembers no account; else null.
 */
export function signedOutViewAt(
  pathname: string,
  storage = browserStorage()
): SignedOutViewRoute | null {
  const route = routeInApp(pathname)
  return isViewRoute(route) && readAccountHint(storage) === null ? route : null
}

/**
 * What the app's first render at `pathname` waits on: the signed-out view's
 * schemas when it opens on one, else the whole dataset. The rest loads once
 * the route has (`main.tsx`), not beside it.
 */
export function firstPaintSchemas(pathname: string, storage = browserStorage()): SchemaList {
  const view = signedOutViewAt(pathname, storage)
  return view === null ? 'all' : [...SIGNED_OUT_VIEWS[view]]
}

/** Set on `<html>` by the shell's head script to the signed-out view's route the document opens on. */
export const SIGNED_OUT_VIEW_ATTRIBUTE = 'data-signed-out-view'

/**
 * Set on `<html>` once the faces are in (or failed, or 3 s passed): until
 * then the marked view is laid out but not painted (`styles/build/screens.css`).
 * Painted in the fallback first, the sign-in panel's text is smaller than the
 * live one that replaces it, which a browser then counts as the page's
 * largest paint; its faces are preloaded with the stylesheets, so the wait is
 * short. The front door does not wait: its largest text is the tagline, whose
 * hand is preloaded (`frontDoorFontScript`) and is narrower than its fallback.
 */
export const SIGNED_OUT_FONTS_ATTRIBUTE = 'data-signed-out-fonts'

/** The class of each view the build draws into the shell, shown by `SIGNED_OUT_VIEW_ATTRIBUTE` (`styles/build/screens.css`). */
export const SIGNED_OUT_STATIC_CLASS = 'su-signed-out-static'

/**
 * Whether the app's landing pages are front doors, with no tabs of their own to
 * stand in for the area rail: signed out, or settling with no session stored.
 */
export function isFrontDoor(status: SyncStatus, storage = browserStorage()): boolean {
  return status === 'signedOut' || (status === 'syncing' && storedSessionAccount(storage) === null)
}
