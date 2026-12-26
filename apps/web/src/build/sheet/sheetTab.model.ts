/**
 * A Live Sheet's pages (the shared sheet layout's tabs, on the section they switch):
 * each a real address, `?tab=story`. The Sheet page is what it plays with, its
 * rules printed; Cargo is what a mech or a crawler holds; Related units are who
 * it is assigned to, where one of them has no tab of its own (`assignedRail`); Story is the unit's words (its strip keeps its short lines
 * too); Log is the Change Log, for a sheet the viewer may write. A pilot in a
 * Game has one more, the Party: all a Game adds to the sheet, so it is the
 * same sheet in a Game and out of one. Between the Sheet and the rest stand a
 * pilot's linked sheets: their mech, their crawler and each companion
 * (`linkedTabs.model.ts`).
 */

import { useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { createContext, useContext, useEffect, useState } from 'react'
import { createStore } from '../../lib/createStore'
import { buildSheetCopy } from '../../messages/build-sheet'
import { useSheetInset } from './sheetInset.model'

/** A page of the unit's own. */
export type OwnSheetTab = 'sheet' | 'cargo' | 'related' | 'story' | 'log' | 'party'

/** A linked unit's whole sheet, on its pilot's. */
export type LinkedSheetTab = 'mech' | 'crawler' | `companion-${string}`

export type SheetTab = OwnSheetTab | LinkedSheetTab

/** In order, the Party last: joining a Game moves no other tab. */
export const SHEET_TABS: readonly OwnSheetTab[] = [
  'sheet',
  'cargo',
  'related',
  'story',
  'log',
  'party'
]

export const TAB_LABEL: Record<OwnSheetTab, string> = {
  sheet: buildSheetCopy('sheetTab'),
  cargo: buildSheetCopy('cargo'),
  related: buildSheetCopy('relatedUnits'),
  story: buildSheetCopy('storyTab'),
  log: buildSheetCopy('logTab'),
  party: buildSheetCopy('party')
}

/** Whether a tab shows a linked unit's sheet. */
export const isLinkedTab = (tab: string): tab is LinkedSheetTab =>
  tab === 'mech' || tab === 'crawler' || tab.startsWith('companion-')

/** A raw `?tab=` as a page, the Sheet for anything else. */
function sheetTab(raw: unknown): SheetTab {
  if (typeof raw === 'string' && isLinkedTab(raw)) return raw
  return SHEET_TABS.find(tab => tab === raw) ?? 'sheet'
}

/**
 * The tab's address: this page's path with the tab it names (every link names
 * its tab, so only one reads as here). A path, so the router takes it in place.
 */
export function sheetTabHref(path: string, tab: SheetTab): string {
  return `${path}?tab=${encodeURIComponent(tab)}`
}

/** The page being shown, from the address (`?tab=`), live as it changes, and the path it is on. */
export function useSheetTabFromAddress(): { tab: SheetTab; path: string } {
  const router = useRouter({ warn: false })
  const read = (): SheetTab => {
    // A router stands in for the address where there is one (a test's partial
    // router may have no state: then the address is read directly).
    const search: unknown = router?.state?.location?.search
    if (search && typeof search === 'object') return sheetTab((search as { tab?: unknown }).tab)
    if (typeof location === 'undefined') return 'sheet'
    return sheetTab(new URLSearchParams(location.search).get('tab'))
  }
  const path = (): string =>
    router?.state?.location?.pathname ?? (typeof location === 'undefined' ? '/' : location.pathname)
  const [tab, setTab] = useState<SheetTab>(read)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` follows `router`
  useEffect(() => {
    setTab(read())
    if (typeof router?.subscribe !== 'function') return
    return router.subscribe('onResolved', () => setTab(read()))
  }, [router])
  return { tab, path: path() }
}

/** What a body draws: one tab's page, or every page at once, on a tab of its pilot's sheet. */
export type SheetPage = SheetTab | 'whole'

/** The page a sheet's body draws (`LiveSheet` provides it). */
export const SheetTabContext = createContext<SheetPage>('sheet')

/** The path the body's tabs are on, to go to another (`LiveSheet`); null where it has none. */
export const SheetTabGoContext = createContext<{ path: string } | null>(null)

export const useSheetTab = (): SheetPage => useContext(SheetTabContext)

/**
 * The Change Log as a page (`Sheet`, for a sheet the viewer may write): the
 * Log tab shows only where there is one.
 */
export const SheetLogContext = createContext<ReactNode>(null)

const linkedLabel = (tab: LinkedSheetTab): string =>
  tab === 'mech'
    ? buildSheetCopy('mech')
    : tab === 'crawler'
      ? buildSheetCopy('crawler')
      : buildSheetCopy('companion')

/**
 * The browser tab's words for a sheet: the page of it on show first, "Story,
 * Bonesaw", so two tabs of one sheet tell apart. Its own first page is the name alone.
 */
export function useTabbedName(name: string): string {
  const tab = useShownTab(state => state.tab)
  if (tab === 'sheet') return name
  return `${isLinkedTab(tab) ? linkedLabel(tab) : TAB_LABEL[tab]}, ${name}`
}

/** The tab on show, as the page's own sheet settled it: an address can ask for one it lacks. */
const useShownTab = createStore<{ tab: SheetTab }>({ tab: 'sheet' })

/** `LiveSheet` says which of its tabs it shows; one inside another's page says nothing. */
export function useSayShownTab(tab: SheetTab): void {
  const inset = useSheetInset() !== null
  useEffect(() => {
    if (inset) return
    useShownTab.setState({ tab })
    return () => useShownTab.setState({ tab: 'sheet' })
  }, [tab, inset])
}
