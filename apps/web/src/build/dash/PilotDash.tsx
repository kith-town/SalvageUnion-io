/**
 * PilotDash — a pilot's sheet as a dashboard, in the order the printed sheet
 * is used at the table. Read and Edit are this one layout (R11): Edit adds
 * its controls in place, never a second form.
 *
 *   The strip, the same on every tab, in Read and in Edit: the portrait, HP,
 *     AP and Training Points; under them Motto, Keepsake and Background, each
 *     with its once-a-Downtime Use; About beside them, shortened. Edit makes
 *     each max a field and each of the three lines its own.
 *   Sheet: the Inventory, each item a card with its rules (`RuleCards`), then
 *     the class's trees as the class page draws them (R48), the taken abilities
 *     in ink with their rules, the rest greyed, a header line each, then any
 *     Generic abilities taken. Edit: Conditions, Manage Equipment, each item's
 *     condition, Uses, Details and remove, the adder for a carried thing of the
 *     table's, Manage Abilities, and each taken ability's Spend AP and Used.
 *   Related units: who they are assigned to, companions included (R70).
 *   Story: everything written about them, beside the portrait; Edit's fields.
 */

import { pilotLabel } from 'game-domain/pilotLabel'
import type { Pilot } from 'game-domain/schemas/pilot'
import type { ReactNode } from 'react'
import type { RefAbility, RefMetaEntity } from 'salvageunion-reference'
import { CONDITION_LABELS, toEntityModel } from 'salvageunion-reference'
import {
  Prose,
  RuleBreakMark,
  SlotGrid,
  STRIP_ART,
  StatMeaning,
  Strip,
  StripNote
} from '../../components/app'
import type { LedgerColumn, LedgerRow } from '../../components/index'
import { AbilityTrack, Button, capsLabel, Ledger, SlabSection, Stat } from '../../components/index'
import { EntityPhoto } from '../../components/shared/EntityPhoto'
import { cn } from '../../lib/cn'
import { classArt } from '../../lib/photos/defaultArt'
import { copiesOf, copyCondition } from '../../lib/rules/equipmentCopies'
import { injuryLines } from '../../lib/rules/injuries'
import { cycleCondition } from '../../lib/rules/mechItems'
import { isPartnerEquipment } from '../../lib/rules/partnerGrants'
import {
  equipmentMaxUses,
  equipmentSlotCost,
  genericEntrySlots,
  resolveEquipment
} from '../../lib/rules/pilotInventory'
import { runWrite } from '../../lib/runWrite'
import { buildSheetCopy } from '../../messages/build-sheet'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { UnitsStore } from '../../replica/units'
import { useDueRolls, useRollShortcut } from '../roll/rollContext.model'
import { AbilityMenu, GenericEntryAdder, PilotAbilityItem } from '../sheet/PilotSheetItems'
import type { PilotPicker } from '../sheet/PilotSheetPickers'
import type { AbilityEntry, AbilityTreeGroup, PilotSheetModel } from '../sheet/pilotSheet.model'
import { inventoryEmpty } from '../sheet/pilotSheet.model'
import type { PilotSheetActions } from '../sheet/pilotSheetActions.model'
import { usePrinting } from '../sheet/printing.model'
import { ConditionStep, EquipmentDetails, SheetRemoveButton, UsesStep } from '../sheet/rowControls'
import { isLinkedTab, useSheetTab } from '../sheet/sheetTab.model'
import type { UsedTraitKey } from '../sheet/UsedChip'
import { UsedChip } from '../sheet/UsedChip'
import { unmadeChoiceChip } from '../wizard/pickColumns'
import { Cost } from './Cost'
import { Dash, DashColumn, DashGroup, DashStory } from './Dash'
import { actionWord, gearLine } from './gearLine'
import { itemFact } from './itemFact.model'
import { AilmentsEditor, PilotAilments } from './PilotAilments'
import { pilotVitalRows } from './pilotVitalRows.model'
import { RowRules } from './RowRules'
import { RuleCards } from './RuleCards'
import { useStoryMore } from './useStoryMore'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

const ABILITY_COLUMNS: readonly LedgerColumn[] = [
  { key: 'action', label: buildSheetCopy('action'), kind: 'text' },
  {
    key: 'cost',
    label: buildSheetCopy('cost'),
    title: buildSheetCopy('activationCost'),
    phone: true
  }
]

// What the item does, as the printed sheet lists it; the kind of action it
// takes, and its slots where they are not one, are the line under its name.
const GEAR_COLUMNS: readonly LedgerColumn[] = [
  { key: 'range', label: buildSheetCopy('rng'), title: buildSheetCopy('range'), phone: true },
  { key: 'damage', label: buildSheetCopy('dmg'), title: buildSheetCopy('damage'), phone: true },
  // A Uses count is a column, not a chip on the name (L4); Edit steps it in place.
  { key: 'uses', label: buildSheetCopy('uses'), phone: true }
]

/** A card's foot has room for its slots; the Ledger says them under the name. */
const GEAR_CARD_COLUMNS: readonly LedgerColumn[] = [
  ...GEAR_COLUMNS,
  { key: 'slots', label: buildSheetCopy('slots') }
]

/**
 * One tree on its track under a slab naming it, as the class page draws it
 * (`ClassAbilityTree`, R48): each ability its Mini, the taken ones in ink with
 * their rules, the rest greyed, header-only, in Read and Edit alike.
 */
function TreeTrack({
  group,
  render
}: {
  group: AbilityTreeGroup
  render: (entry: AbilityEntry) => ReactNode
}) {
  const byId = new Map(group.abilities.map(entry => [entry.ability.id, entry]))
  const track = group.track ?? 'core'
  return (
    // A tree's name is a heading under its group's (`DashGroup`'s h2); the
    // Minis on its track hold none (N3).
    <SlabSection
      as="h3"
      title={group.tree}
      count={track === 'legendary' ? buildSheetCopy('chooseOne') : undefined}
      size="mini"
      className="su-ability-tree__group"
      bodyClassName="su-ability-tree__track"
    >
      <AbilityTrack
        abilities={group.abilities.map(entry => entry.ability)}
        track={track}
        renderAbility={(ability: RefAbility) => {
          const entry = byId.get(ability.id)
          return entry ? render(entry) : null
        }}
      />
    </SlabSection>
  )
}

type PilotDashProps = {
  pilot: Pilot
  model: PilotSheetModel
  actions: PilotSheetActions
  /** The viewer may write it, so HP, AP, Training Points and the Used marks step in Read (R11). */
  live: boolean
  /** Edit: the same dashboard with its controls in place. */
  edit?: boolean
  /** Opens a collection's picker (Edit's Manage). */
  onManage?: (picker: PilotPicker) => void
  /** Beside Training Points: opens where they are spent. */
  learn?: (points: number) => ReactNode
  /** Where an item's choices are saved (Edit's Details). */
  store: UnitsStore
  /** Related units, companions included (R70), last on the sheet. */
  linkedUnits?: ReactNode
  /** A phone: one column, the Inventory first. */
  phone: boolean
}

export function PilotDash({
  pilot,
  model,
  actions,
  live,
  edit = false,
  onManage,
  learn,
  store,
  linkedUnits,
  phone
}: PilotDashProps) {
  const tab = useSheetTab()
  const printing = usePrinting()
  const storyMore = useStoryMore()
  const shortcut = useRollShortcut()
  const writes = live || edit
  const { atZero } = useDueRolls()
  const vitals = pilotVitalRows({ pilot, model, actions, writes, edit, learn, due: atZero })
  const used = pilot.usedAbilities ?? []
  const injuries = injuryLines(pilot)
  const foot =
    pilot.conditions.length + injuries.length > 0 ? (
      <PilotAilments conditions={pilot.conditions} injuries={injuries} />
    ) : undefined
  const portrait = {
    photo: pilot.photo,
    fallback: classArt(pilot.classRef),
    name: pilotLabel(pilot),
    frame: STRIP_ART
  }
  const art = <EntityPhoto {...portrait} />

  /** A taken ability, in ink with its rules; an untaken one greyed, no controls (R48). */
  const renderAbility = ({ slug, ability, unlearned }: AbilityEntry) => (
    <div key={slug} className={unlearned ? 'su-pilot-ability--unlearned' : undefined}>
      <PilotAbilityItem
        ability={ability}
        currentAP={model.ap}
        used={used.includes(slug)}
        onSpend={actions.handleSpendAP}
        onToggleUsed={next => actions.handleAbilityUsedChange(slug, next)}
        readOnly={!edit || !!unlearned}
        full={!unlearned}
        act={unlearned ? undefined : shortcut({ slug })}
      />
    </div>
  )
  const takenAny =
    model.classTrees.some(group => group.abilities.some(entry => !entry.unlearned)) ||
    model.unresolvedAbilities.length > 0

  const generic = model.genericAbilities.filter(entry => !entry.unlearned)
  const genericRows: LedgerRow[] = generic.map(entry => {
    const ability = toEntityModel(entry.ability)
    const action = actionWord(ability.actionType)
    const isUsed = used.includes(entry.slug)
    return {
      id: entry.slug,
      name: ability.title,
      entityRef: ability.ref,
      meta: action === '' ? undefined : <span className="su-open__phone-only">{action}</span>,
      stamp: isUsed && !edit ? <Stat size="mini" label={buildSheetCopy('used')} /> : undefined,
      controls: edit ? (
        <AbilityMenu
          ability={entry.ability}
          currentAP={model.ap}
          used={isUsed}
          onSpend={actions.handleSpendAP}
          onToggleUsed={next => actions.handleAbilityUsedChange(entry.slug, next)}
        />
      ) : (
        shortcut({ slug: entry.slug })
      ),
      cells: [action, ability.cost ? <Cost key="cost" cost={ability.cost} /> : ''],
      detail: <RowRules entity={entry.ability} item={edit ? undefined : entry.slug} />
    }
  })

  const gear: LedgerRow[] = [
    // Each copy its own row and its own condition (r6 E16).
    ...copiesOf(model.ordinaryEquipment).map(({ slug, copy, count }): LedgerRow => {
      const entity = resolveEquipment(slug)
      const condition = copyCondition(pilot.equipmentConditions, slug, copy, count)
      const usesLeft = pilot.equipmentUses?.[slug]
      const maxUses = equipmentMaxUses(entity)
      const selections = pilot.equipmentChoices?.[slug]
      // The player's item: its picks and the crawler's Tech Level change its
      // Range, Damage and traits, as its card does (R60).
      const instance = {
        condition,
        ...(selections ? { selections } : {}),
        ...(typeof model.scalingParent?.techLevel === 'number'
          ? { techLevel: model.scalingParent.techLevel }
          : {})
      }
      const chosen = Object.values(selections ?? {})
        .flat()
        .filter((value): value is string => typeof value === 'string')
      // R59: gear an ability grants prints its rules under the ability alone.
      const granted = model.granted.has(slug) || (pilot.abilities ?? []).includes(slug)
      const item = entity ? toEntityModel(entity, instance) : undefined
      const name = entity?.name ?? slug
      const hasChoices = Array.isArray(entity?.choices) && (entity?.choices.length ?? 0) > 0
      const made = chosen.map(picked => (
        <Stat key={picked} size="mini" label={buildSheetCopy('chosen')} value={picked} />
      ))
      // A choice not yet made says so, Read too (PT-31). A granted drone's or
      // companion's is set up on its own card (ADR-028).
      const unmade =
        entity && hasChoices && !isPartnerEquipment(slug)
          ? unmadeChoiceChip(entity.choices ?? [], selections)
          : undefined
      const chips = unmade ? [...made, unmade] : made
      return {
        id: copy > 1 ? `${slug}#${copy}` : slug,
        name,
        entityRef: item?.ref,
        meta: entity ? undefined : buildSheetCopy('unknown'),
        stamp: edit ? (
          chips.length > 0 ? (
            chips
          ) : undefined
        ) : condition !== 'intact' || chips.length > 0 ? (
          <>
            {condition !== 'intact' && (
              <Stat size="mini" label={CONDITION_LABELS[condition]} state="critical" />
            )}
            {chips}
          </>
        ) : undefined,
        controls: edit ? (
          <>
            <ConditionStep
              name={name}
              condition={condition}
              onCycle={() =>
                runWrite(() =>
                  actions.handleEquipmentConditionChange(
                    slug,
                    cycleCondition(condition),
                    copy,
                    count
                  )
                )
              }
            />
            {maxUses !== null && (
              <UsesStep
                name={name}
                remaining={usesLeft ?? maxUses}
                max={maxUses}
                onChange={next => actions.handleUsesChange(slug, next)}
              />
            )}
            {entity && hasChoices && (
              <EquipmentDetails
                slug={slug}
                equipment={entity as RefMetaEntity & { name: string }}
                pilotId={pilot.id}
                seed={selections}
                scalingParent={model.scalingParent}
                store={store}
              />
            )}
            {!model.granted.has(slug) && (
              <SheetRemoveButton name={name} onRemove={() => actions.toggleEquipment(slug)} />
            )}
          </>
        ) : printing || condition !== 'intact' ? undefined : (
          shortcut({ slug })
        ),
        cells: [
          itemFact(entity, item, 'range'),
          itemFact(entity, item, 'damage'),
          !edit && maxUses !== null ? `${usesLeft ?? maxUses}/${maxUses}` : '',
          equipmentSlotCost(entity)
        ],
        under: printing
          ? gearLine(actionWord(item?.actionType), equipmentSlotCost(entity))
          : undefined,
        dim: condition === 'destroyed',
        detail:
          entity && !granted ? (
            <RowRules entity={entity} instance={instance} item={edit ? undefined : slug} />
          ) : undefined
      }
    }),
    ...model.genericInventory.map(
      (entry, index): LedgerRow => ({
        id: entry.id,
        name: entry.qty && entry.qty > 1 ? `${entry.name} ×${entry.qty}` : entry.name,
        meta: entry.note,
        cells: ['', '', '', genericEntrySlots(entry)],
        under: printing ? gearLine('', genericEntrySlots(entry)) : undefined,
        controls: edit ? (
          <SheetRemoveButton
            name={entry.name}
            onRemove={() =>
              actions.handleGenericInventoryChange(
                model.genericInventory.filter((_, i) => i !== index)
              )
            }
          />
        ) : undefined
      })
    )
  ]
  const notes = (
    [
      ['motto', buildSheetCopy('motto')],
      ['keepsake', buildSheetCopy('keepsake')],
      ['background', buildSheetCopy('background')]
    ] as const satisfies readonly (readonly [UsedTraitKey, string])[]
  ).flatMap(([key, label]) =>
    edit || pilot[key].trim() !== ''
      ? [
          <StripNote
            key={key}
            label={label}
            value={pilot[key]}
            onSave={edit ? next => actions.patchPilot({ [key]: next.trim() }) : undefined}
            action={
              <UsedChip
                label={label.toLowerCase()}
                used={pilot.usedToggles?.[key] ?? false}
                onToggle={writes ? next => actions.toggleUsed(key, next) : undefined}
              />
            }
          />
        ]
      : []
  )
  const manage = (picker: PilotPicker, label: string) =>
    edit && onManage ? (
      <Button size="compact" onClick={() => onManage(picker)}>
        {label}
      </Button>
    ) : undefined
  const empty = inventoryEmpty(pilot, model)
  const save = (field: 'appearance' | 'description' | 'pronouns') =>
    edit ? (next: string) => actions.patchPilot({ [field]: next }) : undefined
  const inventory = (!empty || edit) && (
    <div className="su-dash-group" data-sheet-carried="">
      <RuleCards
        edit={edit}
        open
        as="h2"
        title={<StatMeaning statKey="inventory">{buildSheetCopy('inventory')}</StatMeaning>}
        note={
          <>
            <SlotGrid
              size="mini"
              perRow={3}
              used={model.slotsUsed}
              cap={model.slotsCap}
              readOnly={!edit}
              label={buildSheetCopy('inventorySlotsFilled', {
                used: model.slotsUsed,
                cap: model.slotsCap
              })}
            />
            {model.overCapacity && <RuleBreakMark />}
          </>
        }
        actions={manage('equipment', buildSheetCopy('manageEquipment'))}
        columns={printing ? GEAR_COLUMNS : GEAR_CARD_COLUMNS}
        groups={[{ key: 'gear', rows: gear }]}
        empty={buildSheetCopy('nothingCarried')}
      />
      {edit && (
        <GenericEntryAdder
          onAdd={entry => actions.handleGenericInventoryChange([...model.genericInventory, entry])}
        />
      )}
    </div>
  )
  const ailments = edit && <AilmentsEditor pilot={pilot} actions={actions} />
  return (
    <>
      <Strip
        label={buildSheetCopy('unitVitals', { name: pilotLabel(pilot) })}
        art={phone ? undefined : art}
        vitals={vitals}
        cells={notes.length > 0 ? notes : undefined}
        foot={foot}
        aside={
          pilot.description ? (
            <div
              className={cn(
                'su-mast__words su-mast__about',
                storyMore && 'su-mast__about--on-story'
              )}
            >
              <p className={cn('su-mast__head', CAPS)}>{buildSheetCopy('about')}</p>
              <Prose text={pilot.description} lines={printing ? 'all' : 4} onMore={storyMore} />
            </div>
          ) : undefined
        }
      />
      {/* Log, Party and a linked unit's sheet are drawn under the strip by `LiveSheet`. */}
      {tab === 'log' || tab === 'party' || isLinkedTab(tab) ? null : tab === 'related' ? (
        linkedUnits
      ) : tab === 'story' ? (
        <DashStory
          picture={
            edit ? (
              <EntityPhoto
                {...portrait}
                onChange={photo =>
                  store.getState().update('pilot', pilot.id, { photo }, LIVE_SHEET_MANUAL)
                }
              />
            ) : (
              art
            )
          }
          lines={[
            ...(edit
              ? [
                  {
                    key: 'name',
                    label: buildSheetCopy('realName'),
                    value: pilot.name,
                    short: true,
                    // Required: never written empty.
                    onSave: (next: string) => {
                      if (next !== '') actions.patchPilot({ name: next })
                    }
                  },
                  {
                    key: 'pronouns',
                    label: buildSheetCopy('pronouns'),
                    value: pilot.pronouns,
                    short: true,
                    onSave: save('pronouns')
                  }
                ]
              : []),
            {
              key: 'about',
              label: buildSheetCopy('about'),
              value: pilot.description,
              onSave: save('description'),
              placeholder: buildSheetCopy('noBioWrittenYet')
            },
            {
              key: 'appearance',
              label: buildSheetCopy('appearance'),
              value: pilot.appearance,
              onSave: save('appearance'),
              placeholder: buildSheetCopy('noAppearanceRecorded')
            }
          ]}
        />
      ) : (
        <Dash side={printing}>
          {!printing && (ailments || inventory) && (
            <DashColumn label={buildSheetCopy('whatCarries', { name: pilotLabel(pilot) })}>
              {ailments}
              {inventory}
            </DashColumn>
          )}
          <DashColumn label={buildSheetCopy('abilities')}>
            {(takenAny || edit) && (
              <DashGroup
                title={buildSheetCopy('abilities')}
                actions={manage('abilities', buildSheetCopy('manageAbilities'))}
              >
                {!takenAny && (
                  <p className="su-dash-quiet">{buildSheetCopy('noAbilitiesLearnedYet')}</p>
                )}
                {/* The class's trees side by side, as the class page prints them (R48). */}
                {model.classTrees.length > 0 && (
                  <div className="su-pilot-trees" data-form="track">
                    {model.classTrees.map(group => (
                      <TreeTrack key={group.tree} group={group} render={renderAbility} />
                    ))}
                  </div>
                )}
                {model.unresolvedAbilities.length > 0 && (
                  <Ledger
                    open
                    className="su-open--sub su-open--generic"
                    as="h3"
                    title={buildSheetCopy('unknownAbilities')}
                    columns={ABILITY_COLUMNS}
                    groups={[
                      {
                        key: 'unknown',
                        rows: model.unresolvedAbilities.map(slug => ({
                          id: slug,
                          name: slug,
                          meta: buildSheetCopy('unknown'),
                          cells: ['', ''],
                          controls: edit ? (
                            <SheetRemoveButton
                              name={slug}
                              onRemove={() => actions.toggleAbility(slug)}
                            />
                          ) : undefined
                        }))
                      }
                    ]}
                  />
                )}
              </DashGroup>
            )}
          </DashColumn>
          <DashColumn
            label={
              printing ? buildSheetCopy('whatCarries', { name: pilotLabel(pilot) }) : undefined
            }
          >
            {printing && inventory}
            {generic.length > 0 && (
              <div className="su-dash-group">
                <RuleCards
                  edit={edit}
                  open
                  as="h2"
                  title={buildSheetCopy('genericAbilities')}
                  columns={ABILITY_COLUMNS}
                  groups={[{ key: 'generic', rows: genericRows }]}
                />
              </div>
            )}
            {/* Paper is one page: what Story holds and the strip does not. */}
            {printing && pilot.appearance.trim() !== '' && (
              <DashGroup title={buildSheetCopy('appearance')}>
                <Prose text={pilot.appearance} lines="all" />
              </DashGroup>
            )}
            {printing && linkedUnits}
          </DashColumn>
        </Dash>
      )}
    </>
  )
}
