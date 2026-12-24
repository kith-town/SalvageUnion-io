/**
 * The Union bar's app side: which tab a route is under (`unionHere`), and
 * the rules the app applies to the bar (`components/shared/UnionBarSlots.tsx`).
 * The shell's bar is marked for the route it is served on by the same decision
 * (`markUnionRoute`, `worker/shellMeta.ts`), so the right tab paints first.
 */
import { useEffect } from 'react'
import { create } from 'zustand'
import { routeInApp } from './appBase'
import { pageOrigin } from './site'

/** The app's two tabs (ruleset §3.11), by their `data-tool` key: the Builder (`build`) and the Games (`play`). */
export type UnionMode = 'build' | 'play'

/**
 * Which tab a route (a path inside the app) is under: the Games for Your
 * Games, a Game's page, its Prep and its Mediator's Cockpit, an invite (which
 * joins a Game), and NPCs & Encounters's own sheets (an NPC, an encounter:
 * the Kit lists them under Play, ADR-067 §5); the Builder for everything
 * else, a pilot's Play mode among it (ADR-066). A page may know better than
 * its path: see `useBarMode`.
 */
export function unionHere(path: string): UnionMode {
  return PLAY_ROOTS.some(root => path === root || path.startsWith(`${root}/`)) ? 'play' : 'build'
}

/**
 * An area's landing page, whose own tabs name what the area rail would (its
 * shelves, NPCs & Encounters): the bar draws no rail over it.
 */
export function isLanding(path: string): boolean {
  return path === '/' || path === '/campaigns' || path === '/campaigns/'
}

/**
 * The bar's mark on a landing page (`isLanding`), which hides its rail. Signed
 * out the same address is a front door with no tabs, and the rail stays: the
 * shell is one HTML for everybody, so it says `served`, which counts only in a
 * browser with a session stored; the app says `true` once it knows.
 */
export const LANDING_ATTRIBUTE = 'data-landing'

/** Whether a route is a builder: the new-build pages, the Starter Kit and an NPC's redesign. */
export function isBuilder(path: string): boolean {
  return /^\/(?:(?:pilots|mechs|crawlers|npcs)\/new|starter|npcs\/[^/]+\/design)\/?$/.test(path)
}

/**
 * The bar's mark on a builder (`isBuilder`), whose header on a phone leaves out
 * the Search row (`shell.css`). It is on the served shell, so the page under it
 * doesn't move up as the builder arrives. It goes by the address alone, so the
 * header holds still between the NPC designer's two tabs and on a sign-in ask;
 * Search is in the menu there.
 */
export const BUILDER_ATTRIBUTE = 'data-builder'

/** The routes under the Games tab. */
const PLAY_ROOTS = ['/campaigns', '/npcs', '/encounters'] as const

/**
 * A page that knows better than its path: a pilot in a Game is that Game's, so
 * its sheet and its Play mode sit under the Games tab (glossary §9) though they
 * live at `/pilots/…`. The page says so while it is on screen (`useBarMode`);
 * `UnionBarSlots` reads it ahead of `unionHere`.
 */
export const useBarModeStore = create<{ mode: UnionMode | null }>(() => ({ mode: null }))

/** Hold the bar's tab at `mode` while this page is mounted; `null` leaves the path to decide. */
export function useBarMode(mode: UnionMode | null): void {
  useEffect(() => {
    if (mode === null) return
    useBarModeStore.setState({ mode })
    return () => useBarModeStore.setState({ mode: null })
  }, [mode])
}

/**
 * Mark the bar where you are, in place: the mark `markUnionRoute` gives the
 * shell, moved as the app routes. The bar wears the mode (`data-mode`, its
 * colour) and its tab is current.
 */
export function markUnionBar(
  bar: Element,
  mode: UnionMode,
  landing = false,
  builder = false
): void {
  bar.setAttribute('data-mode', mode)
  bar.toggleAttribute(BUILDER_ATTRIBUTE, builder)
  if (landing) bar.setAttribute(LANDING_ATTRIBUTE, 'true')
  else bar.removeAttribute(LANDING_ATTRIBUTE)
  for (const tab of bar.querySelectorAll<HTMLElement>('.su-union-bar__tab[data-tool]')) {
    if (tab.dataset.tool === mode) tab.setAttribute('aria-current', 'true')
    else tab.removeAttribute('aria-current')
  }
}

/**
 * The route a click on one of the bar's links should take in place, or null to
 * leave it to the browser: another tool, a new tab, a modified click.
 */
export function inAppRoute(event: MouseEvent, origin: string = pageOrigin()): string | null {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const link = event.target instanceof Element ? event.target.closest('a') : null
  if (!link || link.target) return null
  const url = new URL(link.getAttribute('href') ?? '', origin)
  if (url.origin !== origin) return null
  const route = routeInApp(url.pathname)
  return route === null ? null : `${route}${url.search}${url.hash}`
}
