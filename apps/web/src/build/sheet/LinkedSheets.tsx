/**
 * A pilot's linked sheets, as their page draws them: which tabs it has
 * (`linkedTabs.model.ts`), whether one is on show, and each one's whole sheet as an
 * inset of the page (`sheetInset.model.ts`).
 */

import type { EntityRef } from 'game-domain/schemas/entity'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import { lazy, Suspense, useContext } from 'react'
import type { UnitsStore } from '../../replica/units'
import type { SheetComposition } from './composition.model'
import type { LinkedSheet } from './LiveSheet'
import type { LinkedTab } from './linkedTabs.model'
import { linkedTabsOf } from './linkedTabs.model'
import { SheetBannerContext } from './readOnlyBanner.model'
import { useSheetEmbed } from './sheetEmbed.model'
import { SheetInsetContext, useSheetInset } from './sheetInset.model'
import { SheetOwnsPage, useSheetTabFromAddress } from './sheetTab.model'

// Opened from a tab: a chunk of its own.
const CompanionSheet = lazy(() =>
  import('../dash/CompanionSheet').then(m => ({ default: m.CompanionSheet }))
)

/**
 * The tabs of `pilot`'s own page. Inside another page (Play's), or itself on a tab,
 * a sheet has only its own. `away`: a unit's sheet is on show, with its own rolls
 * and Undo; the pilot's own companion is written and rolled through the pilot, so
 * the pilot's stay.
 */
export function useLinkedTabs() {
  const { tab: asked } = useSheetTabFromAddress()
  const embed = useSheetEmbed()
  const inset = useSheetInset()
  const ownsPage = useContext(SheetOwnsPage) && embed === null && inset === null
  return (
    pilot: Pilot | null,
    composition: SheetComposition,
    hrefFor: (kind: EntityRef['type'], id: string) => string | undefined
  ): { linkedTabs: LinkedTab[]; away: boolean } => {
    const linkedTabs = pilot && ownsPage ? linkedTabsOf(pilot, composition, hrefFor) : []
    const shown = linkedTabs.find(each => each.tab === asked)
    const away = shown !== undefined && !(shown.shows === 'companion' && shown.hostKind === 'pilot')
    return { linkedTabs, away }
  }
}

export function linkedSheetsOf(
  tabs: readonly LinkedTab[],
  {
    show,
    unit,
    companions,
    hostEdits
  }: {
    /** The route's way to draw one, each located as its own page would. */
    show: ((tab: LinkedTab) => ReactNode) | undefined
    /** Without it: a unit from the pilot's own store, */
    unit: (tab: Extract<LinkedTab, { shows: 'unit' }>) => ReactNode
    /** and a companion. */
    companions: { store: UnitsStore; writes: boolean }
    hostEdits: boolean
  }
): LinkedSheet[] {
  const draw = (tab: LinkedTab): ReactNode =>
    tab.shows === 'unit' ? (
      unit(tab)
    ) : (
      <Suspense fallback={null}>
        <CompanionSheet
          hostKind={tab.hostKind}
          hostId={tab.hostId}
          partnerId={tab.partnerId}
          paged={false}
          {...companions}
        />
      </Suspense>
    )
  return tabs.map(each => ({
    tab: each.tab,
    label: each.label,
    sheet: () => (
      // The page's own banner is about the page: what is said of this unit is its own.
      <SheetBannerContext.Provider value={null}>
        <SheetInsetContext.Provider value={{ hostEdits }}>
          {(show ?? draw)(each)}
        </SheetInsetContext.Provider>
      </SheetBannerContext.Provider>
    )
  }))
}
