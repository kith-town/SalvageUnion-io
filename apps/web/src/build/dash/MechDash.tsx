/**
 * MechDash — A mech's Read sheet as a
 * dashboard, in the order the game uses it at the table.
 *
 *   The strip, the same on every tab, in Read and in Edit: the art, SP · EP ·
 *     Heat live, SYS · MODS · CARGO in their columns, the Quirk, and what its
 *     chassis does.
 *   Sheet: its Weapons, its other Systems, then its Modules, each a card with
 *     its rules printed (`RuleCards`), and what the build costs.
 *   Cargo: its Hold. Related units: who it is assigned to.
 *   Story: what was written about it, and Edit's fields and picture.
 *
 * Edit is the same dashboard with its controls in place (R11): the maxima and
 * the Quirk where they are read; each item's condition, Uses, Repair, Details
 * and remove, Manage, the conditions, the Chassis Modder pick, the Hold's
 * moves and its intake, and the drones' cards under the parts, where their
 * loadouts are fitted. On paper it is one page: the weapons are listed with the
 * Systems, each part prints its rules, and the Hold and Related units follow.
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
import { cargoBreakToast } from '../sheet/ruleBreakToast.model'
import { useSheetTab } from '../sheet/sheetTab.model'
import { SHEET_VITALS } from '../sheet/sheetVitals.model'
import { Cost } from './Cost'
import { Dash, DashColumn, DashGroup, DashStory } from './Dash'
import { ITEM_COLUMNS, itemRows, stackedRows, USES_AT } from './itemRows'
import { mechVitalRows } from './mechVitalRows.model'
import { RowRules } from './RowRules'
import { RuleCards } from './RuleCards'
import { StripAbility } from './StripAbility'
import { unloadLot } from './unloadLot.model'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/** Where Damage stands in an item's line (`ITEM_COLUMNS`). */
const at = (key: string): number => ITEM_COLUMNS.findIndex(column => column.key === key)
const DAMAGE_AT = at('damage')
/** A part that does damage is a weapon: it has a section of its own, not the Systems'. */
const isWeapon = (row: LedgerRow): boolean => (row.cells[DAMAGE_AT] ?? '') !== ''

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
  /** The drones its chassis fields, in Edit: their cards under its parts. */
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
  // The weapons are Systems, in a section of their own over the rest; paper keeps
  // the one list, whose rows count the slots they fill.
  const systems = loadoutRows('system')
  const weapons = printing ? [] : systems.filter(isWeapon)
  const others = printing ? systems : systems.filter(row => !isWeapon(row))
  // On paper each part prints its rules line, with no opener to press (r5 C17).
  const loadout = {
    open: true,
    as: 'h2',
    className: 'su-open--loadout',
    columns: ITEM_COLUMNS,
    whole: printing,
    edit
  } as const
  // What the build is worth, as the Scrap of each Tech Level it takes.
  const scrap = mechScrap(mech).byTechLevel
  const build = (
    <DashColumn key="build" label={buildSheetCopy('whatHas', { name: mech.name })}>
      {weapons.length > 0 && (
        <RuleCards
          {...loadout}
          title={buildSheetCopy('weapons')}
          groups={[{ key: 'weapons', rows: weapons }]}
        />
      )}
      {(others.length > 0 || edit) && (
        <RuleCards
          {...loadout}
          title={buildSheetCopy('systems')}
          actions={manage('system', buildSheetCopy('manageSystems'))}
          empty={mech.systems.length === 0 ? buildSheetCopy('noSystemsInstalled') : undefined}
          tally={slotCount(
            capacity.systemSlotsUsed,
            capacity.systemSlotsMax,
            capacity.asPrinted,
            'systems'
          )}
          groups={[{ key: 'systems', rows: others }]}
        />
      )}
      {(mech.modules.length > 0 || edit) && (
        <RuleCards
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
  // What Edit writes that is no part's: over the parts.
  const marks = edit && (
    <DashColumn key="marks">
      <DashGroup title={buildSheetCopy('conditions')}>
        <MechConditionsEditor mech={mech} store={store} />
      </DashGroup>
      {/* Change Chassis is the header's alone (r6 E7): here, only the Chassis Modder's pick. */}
      {model.chassisModder && (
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
    </DashColumn>
  )
  const hold = (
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
              cells: [lot.tl !== undefined ? <TechLevel key="tl" level={lot.tl} /> : '', lot.units]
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
  )
  // Paper is one page: the Chassis Ability, the Hold and its words come before
  // the build, whose rules run for pages.
  const side = printing && (
    <DashColumn key="side" label={buildSheetCopy('whatCarries', { name: mech.name })}>
      {/* On paper the ability prints whole, its table with it. */}
      {chassisAbilities.map(ability => (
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
      {hold}
      {mech.description && (
        <DashGroup title={buildSheetCopy('about')}>
          <Prose text={mech.description} lines="all" />
        </DashGroup>
      )}
      {(mech.appearance ?? '').trim() !== '' && (
        <DashGroup title={buildSheetCopy('appearance')}>
          <Prose text={mech.appearance ?? ''} lines="all" />
        </DashGroup>
      )}
      {linkedUnits}
    </DashColumn>
  )
  const aside = printing
    ? undefined
    : chassisAbilities.map(ability => (
        <div key={ability.id} className="su-mast__words">
          <p className={cn('su-mast__head', CAPS)}>
            {chassisAbilityHead(ability)}
            <small>{buildSheetCopy('chassisAbility')}</small>
          </p>
          <StripAbility
            entityRef={toEntityModel(ability).ref}
            content={(ability.content ?? []) as ComponentProps<typeof Content>['body']}
            chassisName={model.chassisName}
          />
        </div>
      ))
  const strip = (
    <Strip
      label={buildSheetCopy('unitVitals', { name: mech.name })}
      art={phone ? undefined : art}
      vitals={vitals}
      cells={cells}
      foot={foot}
      aside={chassisAbilities.length > 0 ? aside : undefined}
    />
  )
  // The Log page draws its own list under the strip (`LiveSheet`).
  if (tab === 'log') return strip
  if (tab === 'cargo') {
    return (
      <>
        {strip}
        {hold}
      </>
    )
  }
  if (tab === 'related') {
    return (
      <>
        {strip}
        {linkedUnits}
      </>
    )
  }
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
      <Dash side={printing}>
        {side}
        {marks}
        {build}
      </Dash>
      {partners}
    </>
  )
}
