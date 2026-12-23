/**
 * MechDash — A mech's Read sheet as a
 * dashboard, in the order the game uses it at the table.
 *
 *   The strip, the same on every tab, in Read and in Edit: the art, SP · EP ·
 *     Heat live, SYS · MODS · CARGO in their columns, the Quirk; beside them
 *     the weapons it fires and what its chassis does.
 *   What it has: Systems (a line counts the weapons shown above), then
 *     Modules, a line an item under its slot budget, and what the build costs.
 *   What it carries: Cargo, then the units it is assigned to.
 *   Story: what was written about it, and Edit's fields and picture.
 *
 * Edit is the same dashboard with its controls in place (R11): the maxima and
 * the Quirk where they are read; each item's condition, Uses, Repair, Details
 * and remove, Manage, the conditions, the Chassis Modder pick, the Hold's
 * moves and its intake, and the drones' cards under the columns, where their
 * loadouts are fitted. On paper the weapons are listed with the Systems and
 * each part prints its rules.
 */

import { copyKeys } from 'game-domain/itemCopies'
import type { Crawler } from 'game-domain/schemas/crawler'
import type { Mech } from 'game-domain/schemas/mech'
import type { ComponentProps, ReactNode } from 'react'
import {
  entityRef,
  nameToSlug,
  SalvageUnionReference,
  STAT_LABELS,
  toEntityModel
} from 'salvageunion-reference'
import { Conditions, Prose, STRIP_ART, Strip, StripFigure, StripNote } from '../../components/app'
import type { Content, LedgerColumn, LedgerRow } from '../../components/index'
import { Button, capsLabel, Ledger, Mention, TechLevel, toast } from '../../components/index'
import { EntityPhoto } from '../../components/shared/EntityPhoto'
import { reportCargo } from '../../lib/cargo/reportCargo'
import { changeUndoToast } from '../../lib/changeUndoToast'
import { cn } from '../../lib/cn'
import { chassisArt } from '../../lib/photos/defaultArt'
import { CHASSIS_MODDER } from '../../lib/rules/chassisModder'
import { resolveModule, resolveSystem } from '../../lib/rules/mechItems'
import { mechScrap } from '../../lib/rules/mechScrap'
import { runWrite } from '../../lib/runWrite'
import { buildSheetCopy } from '../../messages/build-sheet'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { UnitsStore } from '../../replica/units'
import { useRollShortcut } from '../roll/rollContext.model'
import { CargoCatTag } from '../sheet/CargoCatTag'
import { CargoLotControls } from '../sheet/CargoLotItem'
import { ChassisModderControl } from '../sheet/chassisControls'
import { HoldAdder } from '../sheet/HoldAdder'
import { MechConditionsEditor } from '../sheet/MechConditionsEditor'
import { MechItemControls } from '../sheet/MechItemMini'
import type { MechSheetModel } from '../sheet/mechSheet.model'
import type { ItemKind, MechSheetActions } from '../sheet/mechSheetActions.model'
import { overSlots, slotCount } from '../sheet/mechSlots.model'
import { usePrinting } from '../sheet/printing.model'
import { FoldEmptyRelated } from '../sheet/relatedUnitsFold.model'
import { cargoBreakToast } from '../sheet/ruleBreakToast.model'
import { useSheetTab } from '../sheet/sheetTab.model'
import { SHEET_VITALS } from '../sheet/sheetVitals.model'
import { Cost } from './Cost'
import { Dash, DashColumn, DashGroup, DashStory } from './Dash'
import { ITEM_COLUMNS, itemRows, stackedRows, USES_AT } from './itemRows'
import { mechVitalRows } from './mechVitalRows.model'
import { RowRules } from './RowRules'
import { StripAbility } from './StripAbility'
import { unloadLot } from './unloadLot.model'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/** Where Range, Damage, Uses and the cost stand in an item's line (`ITEM_COLUMNS`). */
const at = (key: string): number => ITEM_COLUMNS.findIndex(column => column.key === key)
const RANGE_AT = at('range')
const DAMAGE_AT = at('damage')
const ACTION_AT = at('action')
const COST_AT = at('cost')
const SLOTS_AT = at('slots')

/** A part that does damage is a weapon: the strip lists it, not the Systems. */
const isWeapon = (row: LedgerRow): boolean => (row.cells[DAMAGE_AT] ?? '') !== ''

const WEAPON_COLUMNS: readonly LedgerColumn[] = [
  { key: 'range', label: buildSheetCopy('rng'), title: buildSheetCopy('range'), phone: true },
  { key: 'damage', label: buildSheetCopy('dmg'), title: buildSheetCopy('damage'), phone: true },
  { key: 'uses', label: buildSheetCopy('uses'), phone: true }
]

/** A weapon as the strip lists it: its kind of action and its cost on the line under its name. */
const weaponRow = ({ meta: _, controls, ...row }: LedgerRow): LedgerRow => ({
  ...row,
  cells: [row.cells[RANGE_AT], row.cells[DAMAGE_AT], row.cells[USES_AT]],
  under: (
    <span className="su-mast__under">
      {row.cells[ACTION_AT]}
      {row.cells[COST_AT]}
      {controls}
    </span>
  )
})

const CARGO_COLUMNS: readonly LedgerColumn[] = [
  { key: 'tl', label: buildSheetCopy('tl'), title: buildSheetCopy('techLevel') },
  { key: 'units', label: buildSheetCopy('slots'), phone: true }
]

type MechDashProps = {
  mech: Mech
  model: MechSheetModel
  actions: MechSheetActions
  /** The viewer may write it, so the vitals step in Read (R11). */
  live: boolean
  /** Edit: the same dashboard with its controls in place. */
  edit?: boolean
  /** Opens a collection's picker (Edit's Manage). */
  onManage?: (kind: ItemKind) => void
  /** Where an item's choices and the conditions are saved. */
  store: UnitsStore
  crawler: Crawler | null
  linkedUnits?: ReactNode
  /** The drones its chassis fields, in Edit: their cards under the columns. */
  partners?: ReactNode
  /** A phone: the groups stacked. */
  phone: boolean
}

export function MechDash({
  mech,
  model,
  actions,
  live,
  edit = false,
  onManage,
  store,
  crawler,
  linkedUnits,
  partners,
  phone
}: MechDashProps) {
  const tab = useSheetTab()
  const { capacity, cargo } = model
  const vitals = mechVitalRows({ mech, model, actions, writes: live || edit, edit })
  // An item's EP is spent from its row (r5 C9), in a write that names it, with
  // the vitals' one Undo a change (K5); with too little EP left it spends none.
  const spendEP =
    live || edit
      ? (name: string, ep: number) => {
          const from = model.currentEP
          if (from < ep) {
            toast(buildSheetCopy('notEnoughEp', { ep, name, left: from }))
            return
          }
          actions.patchFor({ currentEP: from - ep }, name)
          changeUndoToast({
            id: `mech:${mech.id}:currentEP`,
            label: SHEET_VITALS.ep.short,
            from,
            to: from - ep,
            undo: value => actions.patchMech({ currentEP: value }),
            sheet: { id: mech.id, field: 'currentEP' }
          })
        }
      : undefined
  // Paper hides buttons: a part's condition prints as its stamp.
  const printing = usePrinting()
  const shortcut = useRollShortcut()
  const conditions = mech.conditions ?? []
  const foot =
    conditions.length > 0 ? (
      <>
        <span className={cn('su-strip__foot-label', CAPS)}>{buildSheetCopy('conditions')}</span>
        <Conditions conditions={[...conditions]} />
      </>
    ) : undefined
  const lots = cargo.state.carrierLots
  const { used, cap, free, over } = cargo.usage
  const cells = (
    <>
      <StripFigure
        label={STAT_LABELS.systemSlots.short}
        name={STAT_LABELS.systemSlots.label}
        statKey="systemSlots"
        value={capacity.systemSlotsUsed}
        max={capacity.systemSlotsMax}
        over={overSlots(
          capacity.systemSlotsUsed,
          capacity.systemSlotsMax,
          capacity.asPrinted,
          'systems'
        )}
      />
      <StripFigure
        label={STAT_LABELS.moduleSlots.short}
        name={STAT_LABELS.moduleSlots.label}
        statKey="moduleSlots"
        value={capacity.moduleSlotsUsed}
        max={capacity.moduleSlotsMax}
        over={overSlots(
          capacity.moduleSlotsUsed,
          capacity.moduleSlotsMax,
          capacity.asPrinted,
          'modules'
        )}
      />
      <StripFigure
        label={STAT_LABELS.cargoCapacity.short}
        name={STAT_LABELS.cargoCapacity.label}
        statKey="cargoCapacity"
        value={used}
        max={cap}
        over={over}
      />
      {(edit || (mech.quirk ?? '').trim() !== '') && (
        <StripNote
          wide
          label={buildSheetCopy('quirk')}
          value={mech.quirk ?? ''}
          onSave={edit ? actions.saveQuirk : undefined}
          placeholder={buildSheetCopy('noQuirkRecorded')}
        />
      )}
    </>
  )
  const art = (
    <EntityPhoto
      photo={mech.photo}
      fallback={chassisArt(mech.chassisRef)}
      name={mech.name}
      frame={STRIP_ART}
    />
  )
  // What the chassis itself does (its abilities are records in the actions
  // schema, a Chassis Modder's pick among them).
  const chassisAbilities = model.chassisAbilities
  const modder = model.chassisModder
    ? SalvageUnionReference.Abilities.getBySlug(CHASSIS_MODDER)
    : undefined
  const chassisAbilityHead = (ability: (typeof chassisAbilities)[number]) => {
    const { ref, cost } = toEntityModel(ability)
    return (
      <>
        <Mention entityRef={ref}>{ability.name}</Mention>
        {cost && <Cost cost={cost} />}
        {!printing && shortcut({ slug: mech.chassisRef, action: ability.name })}
        {modder && nameToSlug(ability.name) === model.chassisModder?.current && (
          // The ability a Chassis Modder added names where it comes from.
          <Mention entityRef={entityRef(modder)}>{modder.name}</Mention>
        )}
      </>
    )
  }
  const manage = (kind: ItemKind, label: string) =>
    edit && onManage ? (
      <Button size="compact" onClick={() => onManage(kind)}>
        {label}
      </Button>
    ) : undefined
  /** A collection's lines as Read sets them, copies stacked as a pattern's page does (r7 G7). */
  const readRows = (kind: ItemKind): LedgerRow[] => stackedRows(rowsOf(kind), mech, kind)
  const slugsOf = (kind: ItemKind) => (kind === 'system' ? mech.systems : mech.modules)
  /** Read steps a part's condition from its line; paper hides buttons, so there it prints as its stamp. */
  const rowsOf = (kind: ItemKind): LedgerRow[] => {
    const step = (itemKey: string) => runWrite(() => actions.cycleItemCondition(kind, itemKey))
    const steps = live && !edit && !printing ? step : undefined
    return itemRows(mech, kind, true, spendEP, steps, printing ? undefined : shortcut)
  }
  /** A collection's rows; in Edit each item's controls close its line. */
  const loadoutRows = (kind: ItemKind): LedgerRow[] => {
    if (!edit) return readRows(kind)
    const rows = rowsOf(kind)
    const slugs = slugsOf(kind)
    const itemKeys = copyKeys(slugs)
    const held = (kind === 'system' ? mech.systemConditions : mech.moduleConditions) ?? {}
    return rows.map((row, index) => {
      const slug = slugs[index] ?? ''
      const itemKey = itemKeys[index] ?? slug
      return {
        ...row,
        stamp: undefined,
        // Edit steps the Uses in its controls; the column is Read's.
        cells: row.cells.map((cell, at) => (at === USES_AT ? '' : cell)),
        controls: (
          <MechItemControls
            slug={slug}
            entity={kind === 'system' ? resolveSystem(slug) : resolveModule(slug)}
            condition={held[itemKey] ?? 'intact'}
            usesRemaining={mech.itemUses?.[itemKey]}
            scrapPool={model.scrapPool}
            scrapPoolLocked={cargo.crawlerLocked}
            onStatusCycle={() => runWrite(() => actions.cycleItemCondition(kind, itemKey))}
            onUsesChange={next => runWrite(() => actions.setItemUses(itemKey, next))}
            onRepair={(deductTl, cost) =>
              runWrite(() => actions.repairItem(kind, itemKey, deductTl, cost))
            }
            choices={{ mechId: mech.id, seed: mech.itemChoices?.[slug], store }}
            onRemove={() => actions.removeItem(kind, index)}
          />
        )
      }
    })
  }
  // Edit lists every System with its controls; Read's list leaves the weapons to
  // the strip, and its last line counts the slots they fill.
  const weapons = printing ? [] : readRows('system').filter(isWeapon)
  const systemRows = (): LedgerRow[] => {
    const rows = loadoutRows('system')
    if (edit || weapons.length === 0) return rows
    const slots = weapons.reduce((sum, row) => sum + Number(row.cells[SLOTS_AT] || 0), 0)
    const others = rows.filter(row => !isWeapon(row))
    // Blank, not a dash: but a column no other System fills (Damage) still drops.
    const cell = (index: number) =>
      others.some(row => (row.cells[index] ?? '') !== '') ? <span key={index} /> : ''
    return [
      ...others,
      {
        id: 'weapons-above',
        name: <span className="su-dash-quiet">{buildSheetCopy('weaponsAbove')}</span>,
        cells: ITEM_COLUMNS.map((_, index) => (index === SLOTS_AT ? slots : cell(index)))
      }
    ]
  }
  // On paper each part prints its rules line, with no opener to press (r5 C17).
  const loadout = {
    open: true,
    as: 'h2',
    className: 'su-open--loadout',
    columns: ITEM_COLUMNS,
    whole: printing
  } as const
  // What the build is worth, as the Scrap of each Tech Level it takes.
  const scrap = mechScrap(mech).byTechLevel
  const build = (
    <DashColumn key="build" label={buildSheetCopy('whatHas', { name: mech.name })}>
      {(mech.systems.length > 0 || edit) && (
        <Ledger
          {...loadout}
          title={buildSheetCopy('systems')}
          actions={manage('system', buildSheetCopy('manageSystems'))}
          empty={buildSheetCopy('noSystemsInstalled')}
          tally={slotCount(
            capacity.systemSlotsUsed,
            capacity.systemSlotsMax,
            capacity.asPrinted,
            'systems'
          )}
          groups={[{ key: 'systems', rows: systemRows() }]}
        />
      )}
      {(mech.modules.length > 0 || edit) && (
        <Ledger
          {...loadout}
          title={buildSheetCopy('modules')}
          actions={manage('module', buildSheetCopy('manageModules'))}
          empty={buildSheetCopy('noModulesInstalled')}
          tally={slotCount(
            capacity.moduleSlotsUsed,
            capacity.moduleSlotsMax,
            capacity.asPrinted,
            'modules'
          )}
          groups={[{ key: 'modules', rows: loadoutRows('module') }]}
        />
      )}
      {scrap.length > 0 && (
        <p className="su-dash-quiet">
          {buildSheetCopy('scrapCost', {
            parts: scrap
              .map(({ techLevel, scrap: count }) =>
                buildSheetCopy('scrapCostPart', { scrap: count, tl: techLevel })
              )
              .join(', ')
          })}
        </p>
      )}
    </DashColumn>
  )
  // On paper it comes before the build, whose rules run for pages: the Chassis
  // Ability and the Hold stand on page one.
  const side = (
    <DashColumn key="side" label={buildSheetCopy('whatCarries', { name: mech.name })}>
      {edit && (
        <DashGroup title={buildSheetCopy('conditions')}>
          <MechConditionsEditor mech={mech} store={store} />
        </DashGroup>
      )}
      {/* Change Chassis is the header's alone (r6 E7): here, only the Chassis Modder's pick. */}
      {edit && model.chassisModder && (
        <DashGroup
          title={buildSheetCopy('chassisAbility')}
          actions={
            <ChassisModderControl
              chassisModder={model.chassisModder}
              onModChassis={slug => actions.patchMech({ moddedChassisAbility: slug ?? undefined })}
            />
          }
        />
      )}
      {/* On paper the ability prints whole, its table with it. */}
      {printing &&
        chassisAbilities.map(ability => (
          <DashGroup
            key={ability.id}
            title={buildSheetCopy('chassisAbility')}
            tally={chassisAbilityHead(ability)}
          >
            <div className="su-dash-item su-chassis-ability">
              <RowRules entity={ability} chassisName={model.chassisName} />
            </div>
          </DashGroup>
        ))}
      <div className="su-dash-group" data-storage-side="mech">
        <Ledger
          open
          as="h2"
          title={buildSheetCopy('cargo')}
          tally={{
            label: buildSheetCopy('slots'),
            value: used,
            max: cap,
            ...(over ? { state: 'critical' as const } : {})
          }}
          columns={CARGO_COLUMNS}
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
                    side="mech"
                    cargo={cargo}
                    linked={crawler !== null}
                    onRemove={qty => unloadLot(cargo, lot, qty, mech.id)}
                  />
                ) : undefined,
                cells: [
                  lot.tl !== undefined ? <TechLevel key="tl" level={lot.tl} /> : '',
                  lot.units
                ]
              }))
            }
          ]}
          empty={buildSheetCopy('nothingInTheHold')}
        />
        <div className="su-dash-slots">
          {/* No slot cells; the head counts the slots. */}
          {free > 0 && <span className="su-dash-quiet">{buildSheetCopy('free', { free })}</span>}
        </div>
        {/* Said on the page, not only in a tooltip a touch screen never shows. */}
        {edit && cargo.crawlerLocked !== null && (
          <p className="su-dash-quiet">{cargo.crawlerLocked}</p>
        )}
        {/* Why Stow is greyed, said on the page (r5 B4): it needs a crawler's Storage Bay. */}
        {edit && crawler === null && lots.length > 0 && (
          <p className="su-dash-quiet">{buildSheetCopy('stowNeedsCrawler')}</p>
        )}
        {edit && (
          <HoldAdder
            verb="Load"
            containerLabel={buildSheetCopy('mechHold')}
            onAdd={lot =>
              reportCargo(
                cargo.addMechLot(lot).then(result => {
                  cargoBreakToast(mech.id, cargo.usage, result)
                  return result
                })
              )
            }
          />
        )}
      </div>
      {printing && mech.description && (
        <DashGroup title={buildSheetCopy('about')}>
          <Prose text={mech.description} lines="all" />
        </DashGroup>
      )}
      {printing && (mech.appearance ?? '').trim() !== '' && (
        <DashGroup title={buildSheetCopy('appearance')}>
          <Prose text={mech.appearance ?? ''} lines="all" />
        </DashGroup>
      )}
      {!phone && linkedUnits}
    </DashColumn>
  )
  const [only] = chassisAbilities
  const aside = printing ? undefined : (
    <>
      {weapons.length > 0 && (
        <Ledger
          open
          as="h2"
          className="su-open--strip"
          title={buildSheetCopy('weapons')}
          columns={WEAPON_COLUMNS}
          groups={[{ key: 'weapons', rows: weapons.map(weaponRow) }]}
        />
      )}
      {/* One ability reads here, its first lines; several are named, each a press from its words. */}
      {chassisAbilities.length > 0 && (
        <div className="su-mast__words">
          <p className={cn('su-mast__head', CAPS)}>
            {chassisAbilities.length === 1 && only
              ? chassisAbilityHead(only)
              : buildSheetCopy('chassisAbilities')}
            {chassisAbilities.length === 1 && <small>{buildSheetCopy('chassisAbility')}</small>}
          </p>
          {chassisAbilities.length === 1 && only ? (
            <StripAbility
              entityRef={toEntityModel(only).ref}
              content={(only.content ?? []) as ComponentProps<typeof Content>['body']}
              chassisName={model.chassisName}
            />
          ) : (
            <ul className="su-mast__names">
              {chassisAbilities.map(ability => (
                <li key={ability.id} className={cn('su-mast__head', CAPS)}>
                  {chassisAbilityHead(ability)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  )
  const strip = (
    <Strip
      label={buildSheetCopy('unitVitals', { name: mech.name })}
      art={phone ? undefined : art}
      vitals={vitals}
      cells={cells}
      foot={foot}
      aside={weapons.length + chassisAbilities.length > 0 ? aside : undefined}
    />
  )
  // The Log page draws its own list under the strip (`LiveSheet`).
  if (tab === 'log') return strip
  // The Story page: the strip, then the unit's words in full.
  if (tab === 'story') {
    return (
      <>
        {strip}
        <DashStory
          picture={
            edit ? (
              <EntityPhoto
                photo={mech.photo}
                fallback={chassisArt(mech.chassisRef)}
                name={mech.name}
                frame={STRIP_ART}
                onChange={photo =>
                  store.getState().update('mech', mech.id, { photo }, LIVE_SHEET_MANUAL)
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
              value: mech.description,
              onSave: edit ? actions.saveDescription : undefined,
              placeholder: buildSheetCopy('noDescriptionWrittenYet')
            },
            {
              key: 'appearance',
              label: buildSheetCopy('appearance'),
              value: mech.appearance,
              onSave: edit ? actions.saveAppearance : undefined,
              placeholder: buildSheetCopy('noAppearanceRecorded')
            }
          ]}
        />
      </>
    )
  }
  return (
    <>
      {strip}
      <Dash>
        {/* Keyed, so going to paper and back moves the columns and an open row stays open. */}
        {printing ? [side, build] : [build, side]}
      </Dash>
      {partners}
      {/* A phone leads with the loadout: Related units comes last, and with
          none linked it is one line (r6 E10). */}
      {phone && <FoldEmptyRelated.Provider value>{linkedUnits}</FoldEmptyRelated.Provider>}
    </>
  )
}
