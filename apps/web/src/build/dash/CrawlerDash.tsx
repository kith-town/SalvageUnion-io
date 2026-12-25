/**
 * CrawlerDash — A Union Crawler's Read
 * sheet as a dashboard, in the printed sheet's order.
 *
 *   The strip, the same on every tab, in Read and in Edit: the art, SP and the
 *     Upgrade Pool live, with Upgrade; Tech Level, then Upkeep with Pay Upkeep;
 *     the Scrap Pool with Trade; and what its type does.
 *   Sheet: its bays in the sheet's own order, its weapons after the Armament Bay
 *     that holds them (Jrvs: no section of their own), each a card
 *     (`RuleCards`): its rules, what it does when Damaged, its choices, who
 *     leads it, their Keepsake, Motto and HP, and a stamp only where the bay is
 *     Damaged; then the type's crew.
 *   Cargo: what is Stored, a line a lot. Related units: who is assigned to it.
 *   Story: what was written about it, and Edit's field and picture.
 *
 * Edit is the same dashboard with its controls in place (R11): SP's max where
 * it is read, each bay's condition, Repair, remove, choices and crew lead's
 * fields on its card, + Bay and Crew on the bays' head, the pool's Adjust and
 * the hold's moves and intake, the weapons' Mount and remove, and the type's
 * crew lead's fields. On paper it is one page, the bays a table.
 */

import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { ComponentProps, ReactNode } from 'react'
import { STAT_LABELS, toEntityModel } from 'salvageunion-reference'
import { Conditions, Prose, STRIP_ART, Strip, StripFigure, StripRow } from '../../components/app'
import type { LedgerColumn, LedgerRow, PhoneVital } from '../../components/index'
import {
  Button,
  Content,
  capsLabel,
  embeddedPeekAddress,
  HeaderMenu,
  Mention,
  Stat
} from '../../components/index'
import { EntityPhoto } from '../../components/shared/EntityPhoto'
import type { UseCargoResult } from '../../lib/cargo/useCargo'
import { cn } from '../../lib/cn'
import {
  resolveCrawlerBay,
  resolveCrawlerType,
  resolveCrawlerTypeAbilities
} from '../../lib/crawlerRefs'
import type { CrewAssignment } from '../../lib/npcs/npcModel'
import { assignmentFor } from '../../lib/npcs/npcModel'
import { crawlerTypeArt } from '../../lib/photos/defaultArt'
import { bayGate, upkeepOwed } from '../../lib/rules/crawlerEconomy'
import { resolveCrawlerSystem } from '../../lib/rules/crawlerItems'
import { buildDashCopy } from '../../messages/build-dash'
import { buildSheetCopy } from '../../messages/build-sheet'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { UnitsStore } from '../../replica/units'
import { useRollShortcut } from '../roll/rollContext.model'
import type { CrawlerBayEntry } from '../sheet/CrawlerSheetItems'
import { usePrinting } from '../sheet/printing.model'
import { SheetRemoveButton } from '../sheet/rowControls'
import { useSheetTab } from '../sheet/sheetTab.model'
import type { SheetPatch } from '../sheet/sheetViewProps.model'
import { TypeCrewLead } from '../sheet/TypeCrewLead'
import { BayCraft } from './BayCraft'
import { BayControls, BayDetail } from './BayRow'
import { LeadCell } from './bayLead'
import { leadOf } from './bayLead.model'
import { Dash, DashColumn, DashGroup, DashStory } from './Dash'
import { holdsScrap } from './holdsScrap.model'
import { itemFact } from './itemFact.model'
import type { PhoneAct } from './PhoneActions'
import { PhoneActions } from './PhoneActions'
import { RowRules } from './RowRules'
import { RuleCards } from './RuleCards'
import { ScrapBoard } from './ScrapBoard'
import { StorageBay } from './StorageBay'
import { StripAbility } from './StripAbility'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

const BAY_COLUMNS: readonly LedgerColumn[] = [
  { key: 'lead', label: buildSheetCopy('crewLeadColumn'), kind: 'text', phone: true },
  { key: 'keepsake', label: buildSheetCopy('keepsake'), kind: 'text' },
  { key: 'motto', label: buildSheetCopy('motto'), kind: 'text' },
  { key: 'hp', label: buildSheetCopy('hp'), phone: true }
]

const WEAPON_COLUMNS: readonly LedgerColumn[] = [
  { key: 'range', label: buildSheetCopy('rng'), title: buildSheetCopy('range'), phone: true },
  { key: 'damage', label: buildSheetCopy('dmg'), title: buildSheetCopy('damage'), phone: true }
]

const TYPE_COLUMNS: readonly LedgerColumn[] = [
  { key: 'hp', label: buildSheetCopy('hp'), phone: true }
]

/** Edit's writes, from `CrawlerSheet`; absent, the dashboard reads. */
export type CrawlerDashEdit = {
  patch: SheetPatch
  /** Repair a damaged bay from the pool (`bayRepairPatch`). */
  repairBay: (entry: CrawlerBayEntry, index: number) => void
  /** Scrap the pool is short of a repair: advisory, said on Repair. */
  repairShortfall: number
  /** The expansion bays it may add, and which installed ones it may remove. */
  installable: readonly { slug: string; name: string }[]
  addBay: (slug: string) => void
  removable: ReadonlySet<string>
  removeBay: (index: number) => void
  removeWeapon: (slug: string) => void
  /** Opens the weapons picker: the Armament Bay's Mount. */
  mountWeapons: () => void
  /** The crew board for this crawler (D8). */
  crewHref?: string | undefined
}

type CrawlerDashProps = {
  crawler: Crawler
  mech: Mech | null
  mechHref?: string | undefined
  store: UnitsStore
  cargo: UseCargoResult
  /** The viewer may write session state (SP, the pool, a bay's condition) in Read. */
  liveCondition: boolean
  /** SP, the Upgrade Pool and Upkeep as rows (`CrawlerLiveSheet`). */
  vitals: readonly PhoneVital[]
  /** Pay Upkeep, Upgrade, Trade: the economy's dialogs. */
  vitalActions: readonly { key: string; label: string; onClick: () => void }[]
  linkedUnits?: ReactNode
  crew?: readonly CrewAssignment[] | undefined
  /** Edit: the same dashboard with its controls in place. */
  edit?: CrawlerDashEdit | undefined
  /** A phone: the groups stacked. */
  phone: boolean
}

export function CrawlerDash({
  crawler,
  mech,
  mechHref,
  store,
  cargo,
  liveCondition,
  vitals,
  vitalActions,
  linkedUnits,
  crew,
  edit,
  phone
}: CrawlerDashProps) {
  const tab = useSheetTab()
  const printing = usePrinting()
  const shortcut = useRollShortcut()
  const editing = edit !== undefined
  const tl = crawler.techLevel
  const bays = crawler.crawlerBays ?? []
  const type = crawler.type ? resolveCrawlerType(crawler.type) : null
  const abilities = resolveCrawlerTypeAbilities(crawler.type)
  const upkeep = vitals.find(vital => vital.key === 'upkeep')

  // A Damaged Armament Bay's weapons cannot be used: they say so too.
  const disarmed = bayGate(crawler, 'armament-bay').damaged
  const weapons: LedgerRow[] = crawler.systems.map(slug => {
    const system = resolveCrawlerSystem(slug)
    const model = system ? toEntityModel(system) : undefined
    return {
      id: slug,
      name: model?.title ?? slug,
      entityRef: model?.ref,
      stamp: disarmed ? (
        <Stat size="mini" label={buildSheetCopy('damaged')} state="critical" />
      ) : undefined,
      controls: edit ? (
        <SheetRemoveButton name={model?.title ?? slug} onRemove={() => edit.removeWeapon(slug)} />
      ) : printing ? undefined : (
        shortcut({ slug })
      ),
      // Traits are the rules', not the line's.
      cells: [itemFact(system, model, 'range'), itemFact(system, model, 'damage')],
      detail: system ? <RowRules entity={system} /> : undefined
    }
  })
  const mount = edit && (
    <Button size="compact" onClick={edit.mountWeapons}>
      {buildSheetCopy('mount')}
    </Button>
  )
  // Paper lists them apart, beside the bays' own table.
  const mounted = printing && (weapons.length > 0 || edit) && (
    <RuleCards
      whole
      edit={editing}
      open
      as="h2"
      title={buildSheetCopy('weapons')}
      columns={WEAPON_COLUMNS}
      groups={[{ key: 'weapons', rows: weapons }]}
      actions={mount}
      // A weapon picked on the Armament Bay's own choice is mounted.
      empty={armamentPicked(crawler) ? undefined : buildSheetCopy('noWeaponsMounted')}
    />
  )

  const bayRows: LedgerRow[] = bays.map((entry, index) => {
    const bay = resolveCrawlerBay(entry.bayRef)
    // Only a bay's first slot is crewed by a built NPC (D8).
    const first = bays.findIndex(other => other.bayRef === entry.bayRef) === index
    const assigned = first ? assignmentFor(crew, { kind: 'bay', bayRef: entry.bayRef }) : undefined
    const lead = leadOf(bay?.npc, entry, crawler.bayChoices?.[entry.bayRef], assigned)
    const damaged = (entry.condition ?? 'intact') === 'damaged'
    const name = bay?.name ?? entry.bayRef
    return {
      id: `${entry.bayRef}-${index}`,
      name,
      entityRef: bay ? toEntityModel({ ...bay, npc: undefined }).ref : undefined,
      stamp:
        damaged && !edit ? (
          <Stat size="mini" label={buildSheetCopy('damaged')} state="critical" />
        ) : undefined,
      controls: edit ? (
        <BayControls
          crawlerId={crawler.id}
          entry={entry}
          index={index}
          name={name}
          tl={tl}
          store={store}
          edit={edit}
        />
      ) : undefined,
      // On screen Edit's crew lead card says all of it.
      cells:
        edit && !printing
          ? []
          : [
              lead.name || lead.position ? (
                <LeadCell
                  key="lead"
                  lead={lead}
                  // Paper has a column for it.
                  hp={!printing}
                  peekAt={bay?.npc ? embeddedPeekAddress('crawler-bays', bay.id, 'npc') : undefined}
                />
              ) : (
                ''
              ),
              lead.keepsake,
              lead.motto,
              printing ? lead.hp : ''
            ],
      ...(bay
        ? {
            detailLabel: buildSheetCopy('bayRulesOf', { name: bay.name }),
            detail: (
              <BayDetail
                crawler={crawler}
                entry={entry}
                index={index}
                store={store}
                liveCondition={liveCondition}
                edit={editing}
                assigned={assigned}
                dockedMech={
                  entry.bayRef === 'mech-bay' && mech
                    ? { name: mech.name, href: mechHref }
                    : undefined
                }
                // The Crafting Bay crafts here too, with Play's panel (r7 D7).
                contents={
                  entry.bayRef === 'crafting-bay' && !damaged && (liveCondition || editing) ? (
                    <BayCraft crawler={crawler} mech={mech} store={store} />
                  ) : undefined
                }
              />
            )
          }
        : {})
    }
  })

  // On screen the weapons stand in the bays' list, after the bay that holds them.
  const holds = bays.findLastIndex(entry => entry.bayRef === 'armament-bay')
  const inBays = weapons.map(row => ({
    ...row,
    cells: [...BAY_COLUMNS.map(() => ''), ...row.cells]
  }))
  const listed = printing
    ? bayRows
    : holds < 0
      ? [...bayRows, ...inBays]
      : bayRows.toSpliced(holds + 1, 0, ...inBays)

  const typeLead = type
    ? leadOf(
        type.npc,
        crawler.typeNpc,
        crawler.type ? crawler.bayChoices?.[crawler.type] : undefined,
        assignmentFor(crew, { kind: 'type' })
      )
    : undefined

  const owed = upkeepOwed(tl, crawler.type)
  const press = (keys: readonly string[]) =>
    vitalActions
      .filter(action => keys.includes(action.key))
      .map(action => (
        <Button key={action.key} size="compact" onClick={action.onClick}>
          {action.label}
        </Button>
      ))
  // Each press is in the box of the number it changes.
  const upgrade = press(['upgrade'])
  const gauges = vitals
    .filter(vital => vital.max !== undefined)
    .map(vital =>
      vital.key === 'upgrade' && upgrade.length > 0 ? { ...vital, spend: upgrade } : vital
    )
  const does = phone && !editing ? vitalActions.filter(({ key }) => key !== 'trade') : []
  const banked = vitals.find(vital => vital.key === 'upgrade')
  const acts = does.map(
    ({ key, label, onClick }): PhoneAct => ({
      key,
      name: label,
      note:
        key === 'upkeep'
          ? buildDashCopy('upkeepOf', { scrap: upkeep?.value ?? 0, tl })
          : buildDashCopy('bankedOf', { value: banked?.value ?? 0, max: banked?.max ?? 0 }),
      act: key === 'upkeep' ? buildDashCopy('pay') : label,
      onPress: onClick
    })
  )
  const cells = (
    <>
      <StripFigure
        label={buildSheetCopy('techLevel')}
        name={buildSheetCopy('techLevel')}
        value={tl}
      />
      {/* In one column it is paid from the first of its actions. */}
      {upkeep && acts.length === 0 && (
        <StripFigure
          label={STAT_LABELS.upkeepCost.short}
          // The row's note carries the working where the type takes some off (r4 A8).
          name={upkeep.note ?? buildSheetCopy('tScrapEachDowntime', { tl })}
          value={upkeep.value}
          action={press(['upkeep'])}
          unit={
            owed.less > 0
              ? `${buildSheetCopy('tScrap', { tl })} ${buildSheetCopy('upkeepWorking', owed)}`
              : buildSheetCopy('tScrap', { tl })
          }
        />
      )}
      {/* The phone's counters have no room for a press, so Edit gives it a line. */}
      {phone && editing && banked && upgrade.length > 0 && (
        <StripFigure
          label={banked.name}
          name={banked.name}
          value={banked.value}
          {...(banked.max === undefined ? {} : { max: banked.max })}
          action={upgrade}
        />
      )}
    </>
  )
  const downed = bays
    .filter(entry => entry.condition === 'damaged')
    .map(entry => resolveCrawlerBay(entry.bayRef)?.name ?? entry.bayRef)
  const art = (
    <EntityPhoto
      photo={crawler.photo}
      fallback={crawlerTypeArt(crawler.type)}
      name={crawler.name}
      frame={STRIP_ART}
    />
  )
  const stored = (
    <StorageBay
      crawler={crawler}
      mech={mech}
      cargo={cargo}
      store={store}
      edit={editing}
      writes={liveCondition || editing}
    />
  )
  const aside = (
    <>
      {abilities.map(ability => {
        const model = toEntityModel(ability)
        return (
          <div key={ability.id} className="su-mast__words">
            <p className={cn('su-mast__head', CAPS)}>
              <Mention entityRef={model.ref}>{model.title}</Mention>
              <small>{buildSheetCopy('typeAbility')}</small>
            </p>
            {printing ? (
              <div className="su-dash-prose">
                <Content
                  body={(ability.content ?? []) as ComponentProps<typeof Content>['body']}
                  fontSize="sm"
                />
              </div>
            ) : (
              <StripAbility
                entityRef={model.ref}
                content={(ability.content ?? []) as ComponentProps<typeof Content>['body']}
              />
            )}
          </div>
        )
      })}
    </>
  )
  // On its pilot's sheet, only where there are words to read or write.
  const story = (
    <DashStory
      picture={
        edit ? (
          <EntityPhoto
            photo={crawler.photo}
            fallback={crawlerTypeArt(crawler.type)}
            name={crawler.name}
            frame={STRIP_ART}
            onChange={photo =>
              store.getState().update('crawler', crawler.id, { photo }, LIVE_SHEET_MANUAL)
            }
          />
        ) : (
          art
        )
      }
      lines={[
        {
          key: 'about',
          label: buildSheetCopy('about'),
          value: crawler.description,
          onSave: edit
            ? next => edit.patch({ description: next === '' ? undefined : next })
            : undefined,
          placeholder: buildSheetCopy('describeYourCrawler')
        }
      ]}
    />
  )
  const whole = tab === 'whole'
  return (
    <>
      <Strip
        label={buildSheetCopy('unitVitals', { name: crawler.name })}
        art={phone ? undefined : art}
        vitals={gauges}
        cells={cells}
        row={
          <StripRow label={buildSheetCopy('scrapPool')} action={press(['trade'])}>
            {phone && !holdsScrap(crawler.scrapPool) ? (
              <span className="su-marks__value">{buildDashCopy('nothingBanked')}</span>
            ) : (
              <ScrapBoard pool={crawler.scrapPool} />
            )}
          </StripRow>
        }
        foot={
          downed.length > 0 ? (
            <>
              <span className={cn('su-strip__foot-label', CAPS)}>{buildSheetCopy('damaged')}</span>
              <Conditions conditions={downed} />
            </>
          ) : undefined
        }
        actions={phone && !editing && <PhoneActions lead={acts} techLevel={tl} />}
        aside={abilities.length > 0 ? aside : undefined}
      />
      {(tab === 'sheet' || whole) && (
        <Dash side={printing}>
          <DashColumn label={buildSheetCopy('bays')}>
            <RuleCards
              whole={printing}
              edit={editing}
              open
              as="h2"
              title={buildSheetCopy('bays')}
              columns={printing ? BAY_COLUMNS : [...BAY_COLUMNS, ...WEAPON_COLUMNS]}
              groups={[{ key: 'bays', rows: listed }]}
              className="su-open--manifest"
              actions={
                edit ? (
                  <>
                    {!printing && mount}
                    {edit.installable.length > 0 && (
                      // + Bay: a menu of the bays it can add, Crew beside it.
                      <HeaderMenu
                        variant="button"
                        size="compact"
                        trigger={buildSheetCopy('addBay')}
                        label={buildSheetCopy('addAnExpansionBay')}
                        sections={[
                          edit.installable.map(b => ({
                            id: b.slug,
                            label: b.name,
                            onSelect: () => edit.addBay(b.slug)
                          }))
                        ]}
                      />
                    )}
                    {edit.crewHref !== undefined && (
                      <Button
                        href={edit.crewHref}
                        size="compact"
                        aria-label={buildSheetCopy('crewDesignAndAssignCrawler', {
                          name: crawler.name
                        })}
                      >
                        {buildSheetCopy('crew')}
                      </Button>
                    )}
                  </>
                ) : undefined
              }
            />
          </DashColumn>
          <DashColumn label={buildSheetCopy('whatCarries', { name: crawler.name })}>
            {printing && stored}
            {mounted}
            {/* The type's crew lead is a section of its own. */}
            {edit && crawler.type && (
              <DashGroup title={buildSheetCopy('typeCrew')}>
                <TypeCrewLead
                  crawler={crawler}
                  typeRef={crawler.type}
                  store={store}
                  assigned={assignmentFor(crew, { kind: 'type' })}
                />
              </DashGroup>
            )}
            {!edit && typeLead && type && (typeLead.name || typeLead.position) && (
              <RuleCards
                whole={printing}
                open
                as="h2"
                title={buildSheetCopy('typeCrew')}
                columns={TYPE_COLUMNS}
                groups={[
                  {
                    key: 'type',
                    rows: [
                      {
                        id: 'type-lead',
                        name: (
                          <LeadCell
                            lead={typeLead}
                            peekAt={embeddedPeekAddress('crawlers', type.id, 'npc')}
                          />
                        ),
                        cells: [typeLead.hp],
                        under:
                          typeLead.keepsake || typeLead.motto ? (
                            <p className="su-open__clamp">
                              {[
                                typeLead.keepsake &&
                                  `${buildSheetCopy('keepsake')}: ${typeLead.keepsake}`,
                                typeLead.motto && `${buildSheetCopy('motto')}: ${typeLead.motto}`
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          ) : undefined
                      }
                    ]
                  }
                ]}
              />
            )}
            {printing && crawler.description && (
              <DashGroup title={buildSheetCopy('about')}>
                <Prose text={crawler.description} lines="all" />
              </DashGroup>
            )}
            {printing && linkedUnits}
          </DashColumn>
        </Dash>
      )}
      {(tab === 'cargo' || whole) && stored}
      {(tab === 'related' || whole) && linkedUnits}
      {(tab === 'story' || (whole && (editing || (crawler.description ?? '').trim() !== ''))) &&
        story}
    </>
  )
}

/** The Armament Bay's own weapon choice holds a pick. */
function armamentPicked(crawler: Crawler): boolean {
  return Object.values(crawler.bayChoices?.['armament-bay'] ?? {}).some(
    picks => Array.isArray(picks) && picks.length > 0
  )
}
