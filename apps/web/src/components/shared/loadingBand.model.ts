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
 * `split` is a sheet or a Campaign's page, whose name stands on the colour with no cut-out
 * and whose colour runs on down beside the page (`LiveSheet`, `SplitPage`).
 * `sheet`: a unit's, which in one column is its name, its tabs and one row of counters.
 * `under`: its side boxes stand under the page where the halves stack.
 */
type Band = { tone: ChapterTone; acts: boolean; split?: true; sheet?: true; under?: true }

export const LOADING_BANDS = [
  // A companion's band is its own colour; the NPC designer's follows its query.
  ['/companions/', null],
  ['^/npcs/new/?$', null],
  ['^/patterns/?$', { tone: 'mech', acts: false, split: true }],
  // The builders.
  ['^/pilots/new/?$', { tone: 'pilot', acts: false, split: true }],
  ['^/mechs/new/?$', { tone: 'mech', acts: false, split: true }],
  ['^/crawlers/new/?$', { tone: 'crawler', acts: false, split: true }],
  ['^/npcs/[^/]+/design/?$', { tone: 'adversary', acts: true, split: true }],
  // The sheets: yours and the Starter Set's have acts, a shared one has none.
  ['^/(?:pilots|starter/pilot)/', { tone: 'pilot', acts: true, split: true, sheet: true }],
  ['^/p/pilot/', { tone: 'pilot', acts: false, split: true, sheet: true }],
  ['^/(?:mechs|starter/mech)/', { tone: 'mech', acts: true, split: true, sheet: true }],
  ['^/starter/pattern/', { tone: 'mech', acts: true, split: true }],
  ['^/p/mech/', { tone: 'mech', acts: false, split: true, sheet: true }],
  ['^/p/pattern/', { tone: 'mech', acts: false, split: true }],
  ['^/(?:crawlers|starter/crawler)/', { tone: 'crawler', acts: true, split: true, sheet: true }],
  ['^/p/crawler/', { tone: 'crawler', acts: false, split: true, sheet: true }],
  ['^/npcs/', { tone: 'adversary', acts: true, split: true, sheet: true }],
  ['^/p/npc/', { tone: 'adversary', acts: false, split: true, sheet: true }],
  ['^/encounters/add/?$', { tone: 'adversary', acts: false, split: true }],
  ['^/encounters/', { tone: 'adversary', acts: true, split: true }],
  // The hub's New and Join stand in its side; a Campaign's own acts are for its Mediator alone.
  ['^/campaigns/[^/]+', { tone: 'play', acts: false, split: true, under: true }],
  ['^/campaigns(?:/|$)', { tone: 'play', acts: false, split: true }],
  // The Builder's stand in its side too, and the Starter Kit is a builder.
  ['^/$', { tone: 'build', acts: false, split: true }],
  ['^/starter/?$', { tone: 'pilot', acts: false, split: true }]
] as const satisfies readonly (readonly [pattern: string, band: Band | null])[]

/** A band of the list's: the tones alone keep the page's types to the bands there are. */
export type LoadingBandShape = Omit<Band, 'tone'> & {
  tone: Exclude<(typeof LOADING_BANDS)[number][1], null>['tone']
}

/** The band of the page at `pathname` (a site path), or null where it has none to promise. */
export function loadingBandAt(pathname: string): LoadingBandShape | null {
  const route = routeInApp(pathname)
  if (route === null) return null
  return LOADING_BANDS.find(([pattern]) => new RegExp(pattern).test(route))?.[1] ?? null
}
