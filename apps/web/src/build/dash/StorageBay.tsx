/**
 * The Storage Bay on a crawler's dashboard: what is stored, a row a lot. Its
 * Scrap is read on the strip (`ScrapBoard`), on every tab.
 *
 * Adjust opens the Scrap board's counts as steppers (`ScrapSteppers`), in Read
 * too, so the bay is not eighteen controls at rest. Edit adds its controls in
 * place: each lot's Load onto the docked mech and its
 * Unstow, and the Stow intake under the rows. Unstow asks how many and where
 * they go (`UnstowDialog`), and its toast carries Undo (r5 B4).
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import { lazy, Suspense, useState } from 'react'
import type { LedgerColumn } from '../../components/index'
import { Button, Ledger, TechLevel } from '../../components/index'
import { loadableQty, perUnitCost, scrapYield } from '../../lib/cargo/cargoTransfer'
import { reportCargo } from '../../lib/cargo/reportCargo'
import type { UseCargoResult } from '../../lib/cargo/useCargo'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { UnitsStore } from '../../replica/units'
import { CargoCatTag } from '../sheet/CargoCatTag'
import { CargoLotControls } from '../sheet/CargoLotControls'
import { HoldAdder } from '../sheet/HoldAdder'
import { undoToast } from '../sheet/undoToast.model'
import { DashGroup } from './Dash'
import { ScrapSteppers } from './ScrapSteppers'
import type { UnstowTo } from './UnstowDialog'

/** Fetched when Unstow is pressed: the sheet's page load carries none of it. */
const UnstowDialog = lazy(() => import('./UnstowDialog').then(m => ({ default: m.UnstowDialog })))

/**
 * Unstow `qty` of a lot (r5 B4): onto the docked Mech, or out of the bay, and
 * say so with the way back.
 */
function unstow(
  cargo: UseCargoResult,
  crawlerId: string,
  lot: CargoLot,
  qty: number,
  to: UnstowTo
) {
  const part = lot.kind === 'bulk' && lot.qty !== undefined && qty < lot.qty
  if (to === 'mech') {
    const done = cargo.load(lot.id, qty)
    reportCargo(done)
    void done.then(result => {
      if (!result.ok) return
      // A Load prepends what it moved: Undo stows that lot back.
      const moved = result.state.carrierLots[0]
      if (moved === undefined) return
      undoToast(
        buildSheetCopy('loadedName', { name: lot.name }),
        () => reportCargo(cargo.stow(moved.id)),
        crawlerId,
        { stack: true }
      )
    })
    return
  }
  const done = cargo.removeCrawlerLot(lot.id, part ? qty : undefined)
  reportCargo(done)
  void done.then(result => {
    if (!result.ok) return
    const back: CargoLot = part ? { ...lot, qty, units: qty * perUnitCost(lot) } : lot
    undoToast(
      part
        ? buildSheetCopy('unstowedCount', { count: qty, name: lot.name })
        : buildSheetCopy('unstowedName', { name: lot.name }),
      () => reportCargo(cargo.addCrawlerLot(back)),
      crawlerId,
      { stack: true }
    )
  })
}

/**
 * Break a stowed part down into its Salvage Value in Scrap of its Tech Level
 * (Core Book p.97): the lot leaves the bay, the Scrap joins the pool, and the
 * toast's Undo puts the part back while that Scrap is unspent.
 */
function breakDown(cargo: UseCargoResult, crawlerId: string, lot: CargoLot) {
  const done = cargo.scrapCrawlerLot(lot.id)
  reportCargo(done)
  void done.then(result => {
    const scrap = result.ok ? scrapYield(lot) : null
    if (!result.ok || scrap === null) return
    undoToast(
      buildSheetCopy('brokeDownName', {
        name: lot.name,
        count: result.moved ?? scrap.count,
        tl: scrap.tl
      }),
      () => reportCargo(cargo.unscrapCrawlerLot(lot)),
      crawlerId,
      { stack: true }
    )
  })
}

const STORED_COLUMNS: readonly LedgerColumn[] = [
  { key: 'tl', label: buildSheetCopy('techHead'), title: buildSheetCopy('techLevel') },
  { key: 'units', label: buildSheetCopy('units'), phone: true }
]

export function StorageBay({
  crawler,
  mech,
  cargo,
  store,
  edit,
  writes = edit
}: {
  crawler: Crawler
  /** The docked mech: a lot's Load target. */
  mech: Mech | null
  cargo: UseCargoResult
  store: UnitsStore
  edit: boolean
  /** The viewer may write the crawler, so its Scrap is adjusted in Read too (UX audit 47). */
  writes?: boolean
}) {
  const [adjusting, setAdjusting] = useState(false)
  const [unstowing, setUnstowing] = useState<CargoLot | null>(null)
  const stepping = writes && adjusting
  const lots = cargo.state.depotLots

  const adjust = writes ? (
    <Button size="compact" onClick={() => setAdjusting(value => !value)}>
      {adjusting ? buildSheetCopy('doneAdjusting') : buildSheetCopy('adjustScrap')}
    </Button>
  ) : undefined

  return (
    <div className="su-dash-group" data-storage-side="crawler">
      {stepping && (
        <DashGroup title={buildSheetCopy('scrapPool')}>
          <ScrapSteppers crawler={crawler} store={store} />
        </DashGroup>
      )}
      <Ledger
        open
        as="h2"
        title={buildSheetCopy('stored')}
        actions={adjust}
        columns={STORED_COLUMNS}
        groups={[
          {
            key: 'lots',
            rows: lots.map(lot => ({
              id: lot.id,
              name: lot.name,
              meta: lot.cat === 'SCRAP' ? undefined : <CargoCatTag lot={lot} />,
              controls: edit ? (
                <CargoLotControls
                  lot={lot}
                  side="crawler"
                  cargo={cargo}
                  linked={mech !== null}
                  onRemove={() => setUnstowing(lot)}
                  onScrap={() => breakDown(cargo, crawler.id, lot)}
                />
              ) : undefined,
              cells: [lot.tl !== undefined ? <TechLevel key="tl" level={lot.tl} /> : '', lot.units]
            }))
          }
        ]}
        empty={buildSheetCopy('nothingStored')}
      />
      {unstowing !== null && (
        <Suspense fallback={null}>
          <UnstowDialog
            lot={unstowing}
            mechName={mech?.name ?? null}
            fits={mech === null ? 0 : loadableQty(unstowing, cargo.usage.free)}
            onClose={() => setUnstowing(null)}
            onUnstow={(qty, to) => {
              const lot = unstowing
              setUnstowing(null)
              unstow(cargo, crawler.id, lot, qty, to)
            }}
          />
        </Suspense>
      )}
      {edit && (
        <HoldAdder
          verb="Stow"
          containerLabel={buildSheetCopy('storageBay')}
          onAdd={lot => reportCargo(cargo.addCrawlerLot(lot))}
        />
      )}
    </div>
  )
}
