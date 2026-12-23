/**
 * Which chapter band a route's page wears, known from its address alone, so a
 * page that is still loading shows its own colour: in the shell before the app
 * boots (`astro/build/loadingBands.tsx`) and in the app's own waits
 * (`RoutePending`, `SheetSkeleton`).
 *
 * The first pattern that matches a route (a path inside the app) answers. A
 * route that matches none, or one whose band the address does not tell, waits
 * on plain ground. The patterns are strings because the shell's inline script
 * carries them too.
 */

import { routeInApp } from '../../lib/appBase'
import type { ChapterTone } from '../atoms/chapterBandColor'

/**
 * A band before its page: the tone, and whether the page's acts (Share, ⋯)
 * take a row in it where there is no area rail to carry them (`RailActs`).
 */
type Band = { tone: ChapterTone; acts: boolean }

export const LOADING_BANDS = [
  // A Cockpit draws its own bar and no band (`hidesUnionBar`).
  ['^/pilots/[^/]+/play/?$', null],
  ['^/campaigns/[^/]+/mediate/?$', null],
  // A companion's band is its own colour; the NPC designer's follows its query.
  ['/companions/', null],
  ['^/npcs/new/?$', null],
  // The builders and the pattern index: a title alone.
  ['^/pilots/new/?$', { tone: 'pilot', acts: false }],
  ['^/(?:mechs/new|patterns)/?$', { tone: 'mech', acts: false }],
  ['^/crawlers/new/?$', { tone: 'crawler', acts: false }],
  ['^/npcs/[^/]+/design/?$', { tone: 'adversary', acts: false }],
  // The sheets: yours and the Starter Set's have acts, a shared one has none.
  ['^/(?:pilots|starter/pilot)/', { tone: 'pilot', acts: true }],
  ['^/p/pilot/', { tone: 'pilot', acts: false }],
  ['^/(?:mechs|starter/(?:mech|pattern))/', { tone: 'mech', acts: true }],
  ['^/p/(?:mech|pattern)/', { tone: 'mech', acts: false }],
  ['^/(?:crawlers|starter/crawler)/', { tone: 'crawler', acts: true }],
  ['^/p/crawler/', { tone: 'crawler', acts: false }],
  ['^/npcs/', { tone: 'adversary', acts: true }],
  ['^/p/npc/', { tone: 'adversary', acts: false }],
  ['^/campaigns(?:/invite/.*)?/?$', { tone: 'play', acts: false }],
  ['^/campaigns/', { tone: 'play', acts: true }],
  ['^/(?:starter/?)?$', { tone: 'build', acts: true }]
] as const satisfies readonly (readonly [pattern: string, band: Band | null])[]

export type LoadingBandShape = Exclude<(typeof LOADING_BANDS)[number][1], null>

/** The band of the page at `pathname` (a site path), or null where it has none to promise. */
export function loadingBandAt(pathname: string): LoadingBandShape | null {
  const route = routeInApp(pathname)
  if (route === null) return null
  return LOADING_BANDS.find(([pattern]) => new RegExp(pattern).test(route))?.[1] ?? null
}
