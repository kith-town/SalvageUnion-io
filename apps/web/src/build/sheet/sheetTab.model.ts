/**
 * A Live Sheet's pages (the shared sheet layout's tabs, on the section they switch):
 * each a real address, `?tab=story`. The Sheet page is what it plays with, its
 * rules printed; Cargo is what a mech or a crawler holds; Related units are who
 * it is assigned to; Story is the unit's words (its strip keeps its short lines
 * too); Log is the Change Log, for a sheet the viewer may write. A pilot in a
 * Game has one more, the Party: all a Game adds to the sheet, so it is the
 * same sheet in a Game and out of one. Between the Sheet and the rest stand a
 * pilot's linked sheets: their mech, their crawler and each companion
 * (`linkedTabs.model.ts`).
 */

import { useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { createContext, useContext, useEffect, useState } from 'react'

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

/** How the body goes to another tab: its address, or the host's swap in place (`LiveSheet`). */
export const SheetTabGoContext = createContext<{
  path: string
  pick: ((tab: SheetTab) => void) | undefined
} | null>(null)

export const useSheetTab = (): SheetPage => useContext(SheetTabContext)

/**
 * The Change Log as a page (`Sheet`, for a sheet the viewer may write): the
 * Log tab shows only where there is one.
 */
export const SheetLogContext = createContext<ReactNode>(null)

/**
 * Whether a sheet owns the page it is on, so its pages may show and read
 * `?tab=`. False where it is opened inside another page (Play's crewmate
 * sheet): there it is the Sheet page alone, and the host's address is not its.
 */
export const SheetOwnsPage = createContext(true)
