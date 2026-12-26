/**
 * A crawler bay's card on the dashboard: its rules (`BayDetail`) and
 * its Edit controls on the row (`BayControls`).
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { ComponentProps, ReactNode } from 'react'
import { useState } from 'react'
import { EntityChoices, MoreButton } from '../../components/app'
import type { CSSVarStyle } from '../../components/index'
import {
  Button,
  Content,
  damagedEffectOf,
  EntityRollMini,
  SlabSection
} from '../../components/index'
import { ProseSection } from '../../components/ProseSection'
import { useEntityChoices } from '../../components/shared/useEntityChoices'
import { resolveCrawlerBay } from '../../lib/crawlerRefs'
import type { CrewAssignment } from '../../lib/npcs/npcModel'
import { BAY_REPAIR_COST } from '../../lib/rules/crawlerItems'
import { runWrite } from '../../lib/runWrite'
import { buildSheetCopy } from '../../messages/build-sheet'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { UnitsStore } from '../../replica/units'
import { useRollsInOnePlace, useTableShortcut } from '../roll/rollContext.model'
import { bayTable } from '../roll/sheetRoll.model'
import { CrawlerCrewLead } from '../sheet/CrawlerCrewLead'
import type { CrawlerBayEntry } from '../sheet/CrawlerSheetItems'
import { splitBayContent } from '../sheet/CrawlerSheetItems'
import { LinkedUnitLink } from '../sheet/LinkedUnitLink'
import { usePrinting } from '../sheet/printing.model'
import { ConditionStep, SheetRemoveButton } from '../sheet/rowControls'
import type { CrawlerDashEdit } from './CrawlerDash'

/** A bay is whole or damaged, never Destroyed. */
const BAY_CONDITIONS = ['intact', 'damaged'] as const
/** The one style of a clamped rule (`.su-dash-prose[data-clamp]`): how many lines. */
const TWO_LINES = { '--lines': 2 } as CSSVarStyle
const bayCondition = (next: ItemCondition) => (next === 'intact' ? 'intact' : 'damaged')

/** A bay's card: its rules, what a Damaged bay does, its choices and its crew lead. */
export function BayDetail({
  crawler,
  entry,
  index,
  store,
  edit,
  assigned,
  dockedMech,
  contents
}: {
  crawler: Crawler
  entry: CrawlerBayEntry
  index: number
  store: UnitsStore
  /** Edit: its choices pick and its crew lead's fields write. */
  edit: boolean
  assigned: CrewAssignment | undefined
  dockedMech?: { name: string; href: string | undefined } | undefined
  contents?: ReactNode
}) {
  const storeState = store()
  const { selections, setSelections } = useEntityChoices(
    'crawler',
    crawler.id,
    entry.bayRef,
    'bayChoices',
    crawler.bayChoices?.[entry.bayRef],
    store
  )
  const inOnePlace = useRollsInOnePlace()
  const tableShortcut = useTableShortcut()
  const printing = usePrinting()
  const [open, setOpen] = useState(false)
  const bay = resolveCrawlerBay(entry.bayRef)
  if (!bay) return null
  const damaged = (entry.condition ?? 'intact') === 'damaged'
  // Two lines of its rules, the rest a press away; paper prints them whole.
  const whole = printing || open
  const { normal } = splitBayContent(bay.content)
  const damagedText = damagedEffectOf(bay) ?? ''
  const patchEntry = (patch: Partial<CrawlerBayEntry>) =>
    runWrite(() =>
      storeState.updateCrawlerBay(crawler.id, entry.bayRef, patch, index, LIVE_SHEET_MANUAL)
    )
  return (
    <ProseSection own={bay.name}>
      <div className="su-bay-detail">
        <div className="su-bay-detail__part">
          <div
            className="su-dash-prose"
            data-clamp={whole ? undefined : ''}
            style={whole ? undefined : TWO_LINES}
          >
            <Content body={normal as ComponentProps<typeof Content>['body']} fontSize="sm" />
          </div>
          <EntityChoices
            entity={bay}
            selections={selections}
            onSelectionChange={edit ? setSelections : undefined}
            techLevel={crawler.techLevel}
          />
          {whole && (
            <EntityRollMini
              entity={bay}
              disabled={damaged || inOnePlace(bayTable(bay, crawler.type))}
            />
          )}
          {!damaged && tableShortcut(bay.name, bayTable(bay, crawler.type))}
          {contents}
        </div>
        <div className="su-bay-detail__part">
          {/* What Damaged does is what a Damaged bay's card is for. */}
          {damagedText && (whole || damaged) && (
            <SlabSection title={buildSheetCopy('ifDamaged')} size="mini" as="h4">
              <p className="su-dash-prose">{damagedText}</p>
            </SlabSection>
          )}
          {dockedMech && (
            <p className="su-dash-prose">
              {buildSheetCopy('docks')}{' '}
              <LinkedUnitLink kind="mech" name={dockedMech.name} href={dockedMech.href} />
            </p>
          )}
          {/* The crew lead prints once, on the bay's own columns (name,
            Keepsake, Motto, HP); here, what the table wrote about them. */}
          {edit ? (
            // Edit writes the crew lead's fields in place.
            <CrawlerCrewLead
              npc={bay.npc}
              slot={{ schemaName: 'crawler-bays', id: bay.id, name: bay.name }}
              state={entry}
              selections={selections}
              setSelections={setSelections}
              onPatch={patchEntry}
              assigned={assigned}
            />
          ) : (
            (entry.npcDescription?.trim() || (entry.npcFacts ?? []).length > 0) && (
              <SlabSection
                title={buildSheetCopy('crewLeadColumn')}
                size="mini"
                as="h4"
                aria-label={buildSheetCopy('crewLead', { bayName: bay.name })}
              >
                {entry.npcDescription?.trim() && (
                  <p className="su-dash-prose">{entry.npcDescription}</p>
                )}
                {(entry.npcFacts ?? []).length > 0 && (
                  <ul className="su-dash-prose">
                    {(entry.npcFacts ?? []).map(fact => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                )}
              </SlabSection>
            )
          )}
          {!printing && (
            <MoreButton
              open={open}
              label={buildSheetCopy('bayRulesOf', { name: bay.name })}
              onClick={() => setOpen(!open)}
            >
              {buildSheetCopy('bayRules')}
            </MoreButton>
          )}
        </div>
      </div>
    </ProseSection>
  )
}

/** A bay's condition: on its card's band in Read, among its controls in Edit. */
export function BayCondition({
  crawlerId,
  entry,
  index,
  name,
  store
}: {
  crawlerId: string
  entry: CrawlerBayEntry
  index: number
  name: string
  store: UnitsStore
}) {
  const storeState = store()
  return (
    <ConditionStep
      name={name}
      condition={entry.condition ?? 'intact'}
      conditions={BAY_CONDITIONS}
      onSet={next =>
        runWrite(() =>
          storeState.updateCrawlerBay(
            crawlerId,
            entry.bayRef,
            { condition: bayCondition(next) },
            index,
            LIVE_SHEET_MANUAL
          )
        )
      }
    />
  )
}

/**
 * A bay's Edit controls on its row (C8): its condition (a bay is Intact or
 * Damaged, never Destroyed), Repair while Damaged (5 Scrap of the crawler's
 * Tech Level or higher; a short pool is said, never a block), and remove
 * for an expansion bay.
 */
export function BayControls({
  crawlerId,
  entry,
  index,
  name,
  tl,
  store,
  edit
}: {
  crawlerId: string
  entry: CrawlerBayEntry
  index: number
  name: string
  tl: number
  store: UnitsStore
  edit: CrawlerDashEdit
}) {
  const damaged = entry.condition === 'damaged'
  return (
    <>
      <BayCondition crawlerId={crawlerId} entry={entry} index={index} name={name} store={store} />
      {damaged && (
        <Button
          size="mini"
          variant="ink"
          title={
            edit.repairShortfall > 0
              ? buildSheetCopy('costsScrapTechOrHigher', {
                  bayRepairCost: BAY_REPAIR_COST,
                  crawlerTl: tl,
                  repairShortfall: edit.repairShortfall
                })
              : buildSheetCopy('costsScrapTechOrHigher2', {
                  bayRepairCost: BAY_REPAIR_COST,
                  crawlerTl: tl
                })
          }
          onClick={() => edit.repairBay(entry, index)}
        >
          {buildSheetCopy('repair')}
        </Button>
      )}
      {edit.removable.has(entry.bayRef) && (
        <SheetRemoveButton name={name} onRemove={() => edit.removeBay(index)} />
      )}
    </>
  )
}
