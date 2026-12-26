/**
 * The rows a mech's (or a companion's) Systems and Modules read as, and their
 * columns: Out of `MechDash` so a pattern's Page
 * draws the same lines (`PatternLoadoutRows`).
 */

import { copyKeys, slugOfCopy } from 'game-domain/itemCopies'
import type { ItemCondition } from 'game-domain/schemas/itemCondition'
import type { Mech } from 'game-domain/schemas/mech'
import { CONDITION_LABELS, STAT_LABELS, toEntityModel } from 'salvageunion-reference'
import { resolveModuleRef, resolveSystemRef } from 'salvageunion-reference/rules'
import type { LedgerColumn, LedgerRow } from '../../components/index'
import { ChipButton, Stat, TechLevel } from '../../components/index'
import { damageLed, FACT_DOT, rangeWords } from '../../lib/factWords'
import { occurrenceKeys } from '../../lib/occurrenceKeys'
import { itemEconomy, itemUsesRemaining } from '../../lib/rules/mechItems'
import { buildDashCopy } from '../../messages/build-dash'
import type { RollShortcut } from '../roll/rollContext.model'
import type { ItemKind } from '../sheet/mechSheetActions.model'
import { ConditionStep } from '../sheet/rowControls'
import { choicesOf, chosenChips, unmadeChoiceChip } from '../wizard/pickColumns'
import { Cost } from './Cost'
import { itemFact } from './itemFact.model'
import { RowRules } from './RowRules'
import { otherActionNames } from './rowActions.model'

// THE stat order (ledger.md, `ledgerOrder.ts`): where it comes from (TL,
// Slots, SV), then what its action does (type, Range, Damage), the cost last
// on the row's edge, where a player hunts for it mid-turn.
export const ITEM_COLUMNS: readonly LedgerColumn[] = [
  { key: 'tl', label: buildDashCopy('tech'), title: buildDashCopy('techLevel') },
  {
    key: 'slots',
    label: STAT_LABELS.slotsRequired.short,
    title: STAT_LABELS.slotsRequired.label,
    phone: true
  },
  { key: 'sv', label: STAT_LABELS.salvageValue.short, title: STAT_LABELS.salvageValue.label },
  { key: 'action', label: buildDashCopy('action'), kind: 'text' },
  { key: 'range', label: buildDashCopy('range') },
  { key: 'damage', label: buildDashCopy('damage') },
  // A Uses count is a column, not a chip on the name (L4).
  { key: 'uses', label: buildDashCopy('uses'), phone: true },
  {
    key: 'cost',
    label: buildDashCopy('cost'),
    title: buildDashCopy('activationCost'),
    phone: true,
    // Its stamp opens what an EP cost is, as the strip's labels do (r5 C8).
    statKey: 'cost'
  }
]

const typeWord = (type: string | undefined) => (type === 'DownTime' ? 'Downtime' : (type ?? ''))

/** What a row reads: a mech, or a companion (a mech in all but Push). */
export type Fitted = Pick<
  Mech,
  'systems' | 'modules' | 'systemConditions' | 'moduleConditions' | 'itemUses' | 'itemChoices'
>

export function itemRows(
  mech: Fitted,
  kind: ItemKind,
  /** The carrier keeps its items' choices (a mech), so one not yet made is marked. */
  keepsChoices = false,
  /**
   * Spend an item's EP from its row (r5 C9): its cost is the press, naming
   * the item to the write. Absent, the cost only reads.
   */
  spend?: (name: string, ep: number) => void,
  /** Set an item's condition from its row, for whoever may write it; absent, its stamp only reads. */
  onCondition?: (itemKey: string, next: ItemCondition) => void,
  /** An item's way into the sheet's Roll (`useRollShortcut`); absent, its row has none. */
  shortcut?: RollShortcut
): LedgerRow[] {
  const slugs = kind === 'system' ? mech.systems : mech.modules
  const conditions = (kind === 'system' ? mech.systemConditions : mech.moduleConditions) ?? {}
  const keys = occurrenceKeys(slugs)
  const itemKeys = copyKeys(slugs)
  return slugs.map((slug, index) => {
    const entity = kind === 'system' ? resolveSystemRef(slug) : resolveModuleRef(slug)
    const itemKey = itemKeys[index] ?? slug
    const condition = conditions[itemKey] ?? 'intact'
    const economy = entity ? itemEconomy(entity) : undefined
    const maxUses = economy?.maxUses ?? 0
    const ep = economy?.epCost ?? 0
    const model = entity ? toEntityModel(entity) : undefined
    const range = itemFact(entity, model, 'range')
    const damage = itemFact(entity, model, 'damage')
    // Traits stay out of the collapsed row; the row's
    // open view (`RowRules`) lists them.
    const action = typeWord(model?.actionType)
    // A made choice reads as made on the row, Read too (R60): `CHOICE | Bobcat`.
    const chosen = entity ? chosenChips(entity, mech.itemChoices?.[slug]) : undefined
    // A choice not yet made says so, Read too (PT-31).
    const unmade =
      entity && keepsChoices
        ? unmadeChoiceChip(choicesOf(entity), mech.itemChoices?.[slug])
        : undefined
    const step = onCondition ? (
      <ConditionStep
        key="condition"
        name={entity?.name ?? slug}
        condition={condition}
        onSet={next => onCondition(itemKey, next)}
      />
    ) : null
    return {
      id: keys[index] ?? slug,
      // An item the data no longer holds keeps its slug.
      name: entity?.name ?? slug,
      entityRef: model?.ref,
      meta:
        action !== '' ? (
          <span className="su-open__phone-only">
            {[damage && damageLed(damage), range && rangeWords(range), action]
              .filter(Boolean)
              .join(FACT_DOT)}
          </span>
        ) : undefined,
      stamp:
        condition !== 'intact' || chosen || unmade ? (
          <>
            {chosen}
            {unmade}
            {condition === 'intact' ? null : onCondition ? (
              step
            ) : (
              <Stat size="mini" label={CONDITION_LABELS[condition]} state="critical" />
            )}
          </>
        ) : undefined,
      controls: shortcut?.({ slug, itemKey, except: otherActionNames(entity) }),
      cells: [
        entity ? <TechLevel key="tl" level={entity.techLevel} /> : '',
        entity?.slotsRequired ?? '',
        entity?.salvageValue ?? '',
        action,
        range,
        damage,
        maxUses > 0 ? `${itemUsesRemaining(maxUses, mech.itemUses?.[itemKey])}/${maxUses}` : '',
        !model?.cost ? (
          ''
        ) : spend && entity && ep > 0 && condition !== 'destroyed' ? (
          <ChipButton
            key="cost"
            aria-label={buildDashCopy('spendEpFor', { ep, name: entity.name })}
            title={buildDashCopy('spendEpFor', { ep, name: entity.name })}
            onClick={event => {
              // The press spends; it never opens the row.
              event.stopPropagation()
              spend(entity.name, ep)
            }}
          >
            <Cost cost={model.cost} />
          </ChipButton>
        ) : (
          <Cost key="cost" cost={model.cost} />
        )
      ],
      dim: condition === 'destroyed',
      // An Intact item keeps its line clean: it is marked from its rules.
      mark: condition === 'intact' && step ? step : undefined,
      detail: entity ? (
        <RowRules entity={entity} item={shortcut ? slug : undefined} itemKey={itemKey} />
      ) : undefined
    }
  })
}

/** Where the Uses cell stands in a line (`ITEM_COLUMNS`). */
export const USES_AT = ITEM_COLUMNS.findIndex(column => column.key === 'uses')

/** Slots and SV, the cells a stacked line counts for each copy (`ITEM_COLUMNS`). */
const COUNTED_CELLS = [1, 2]

/**
 * Read's lines, copies stacked as a pattern's page lists them (r7 G7): one
 * line a part, "Armour Plating ×2", its Slots and SV for all of them. Copies
 * in different conditions, or with different Uses left, are lines of their
 * own; Edit keeps a line a copy, each with its own Remove.
 */
export function stackedRows(rows: readonly LedgerRow[], unit: Fitted, kind: ItemKind): LedgerRow[] {
  const conditions = kind === 'system' ? unit.systemConditions : unit.moduleConditions
  const states = copyKeys(kind === 'system' ? unit.systems : unit.modules).map(
    (key, at) =>
      `${slugOfCopy(key)} ${conditions?.[key] ?? 'intact'} ${String(rows[at]?.cells[USES_AT])}`
  )
  const seen = new Set<string>()
  return rows.flatMap((row, index) => {
    const state = states[index] ?? row.id
    if (seen.has(state)) return []
    seen.add(state)
    const count = states.filter(each => each === state).length
    if (count === 1) return [row]
    return [
      {
        ...row,
        name: buildDashCopy('stacked', { name: String(row.name), count }),
        cells: row.cells.map((cell, at) =>
          COUNTED_CELLS.includes(at) && typeof cell === 'number' ? cell * count : cell
        )
      }
    ]
  })
}
