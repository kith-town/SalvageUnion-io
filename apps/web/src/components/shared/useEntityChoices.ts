import type { UnitsStore } from '../../replica/units'
/**
 * useEntityChoices — controlled-selection adapter between an entity's persisted
 * per-item choice map and the UI library's ReferenceEntityCard `selections` /
 * `onSelectionChange` props.
 *
 * Given an entity (`entityType`/`entityId`), an item slug, the name of the field
 * that holds the per-item choice map (e.g. 'equipmentChoices'), and a `seed`
 * (the persisted selections for that item, sourced from the canonical loaded
 * entity prop), it returns:
 *   - `selections`: the persisted ChoiceSelections for that one item.
 *   - `setSelections`: persists the next ChoiceSelections for that item without
 *     clobbering sibling items' choices or any other field.
 *
 * Read path (`selections`): sourced from `seed` — the selections passed in by the
 * caller, which it derives from the canonical entity prop (e.g. the snapshot or
 * loaded pilot). This makes read-only/snapshot rendering correct even when the
 * live store has no entity (a viewer of a share link does not own the pilot
 * locally), and avoids async-hydration flashes since it does not re-fetch from
 * the store during render.
 *
 * Write path (`setSelections`): reads the FRESHEST field map from the store at
 * call time (not the render-time prop), mirroring PilotSheet's
 * handleEquipmentConditionChange. This keeps rapid sequential toggles from
 * stomping each other. Its identity tracks `storeState` (it is recreated when the
 * store mutates), consistent with the condition-change handler convention.
 *
 * Dep-injection (store) makes the hook unit-testable without module mocking
 * (NO mock.module() in tests).
 */

import { useCallback } from 'react'
import { runWrite } from '../../lib/runWrite'
import { LIVE_SHEET_MANUAL } from '../../replica/provenance'
import type { EntityForType, EntityType } from '../../replica/types'
import { useUnits } from '../../replica/units'
import type { ChoiceSelections } from '../index'

/**
 * Stable empty-selections reference.
 *
 * NOTE: `ReferenceEntityCard` is NOT memoized — it is a plain `export function`
 * (see the end of `ReferenceEntityCard.tsx`), and `React.memo` appears nowhere
 * in this repo as code.
 *
 * The stable reference is kept anyway: a
 * fresh `{}` per render is exactly what would defeat a memo, so holding one
 * identity is what makes adding it a one-line change instead of a hunt. Frozen
 * so it cannot be mutated.
 */
const EMPTY_SELECTIONS: ChoiceSelections = Object.freeze({})

/** Keys of an entity whose value is a per-item choice map (slug → ChoiceSelections). */
type ChoiceMapField<T extends EntityType> = {
  [K in keyof EntityForType<T>]: EntityForType<T>[K] extends
    | Record<string, ChoiceSelections>
    | undefined
    ? K
    : never
}[keyof EntityForType<T>] &
  string

type UseEntityChoicesResult = {
  /** Persisted selections for this one item (empty object when none). */
  selections: ChoiceSelections
  /** Persist the next selections for this item, merging with siblings. */
  setSelections: (next: ChoiceSelections) => void
}

export function useEntityChoices<T extends EntityType>(
  entityType: T,
  entityId: string,
  itemSlug: string,
  field: ChoiceMapField<T>,
  /**
   * Persisted selections for this item, sourced from the canonical entity prop
   * (e.g. snapshot/loaded pilot). Used directly as the controlled `selections`
   * so read-only/snapshot rendering does not depend on the live store.
   */
  seed: ChoiceSelections | undefined,
  /** Injectable store — defaults to useUnits. Pass a stub in tests. */
  store: UnitsStore = useUnits
): UseEntityChoicesResult {
  const storeState = store()

  const selections: ChoiceSelections = seed ?? EMPTY_SELECTIONS

  const setSelections = useCallback(
    (next: ChoiceSelections) => {
      // Read the freshest field map from the store (not a render-time closure)
      // so concurrent edits to sibling items aren't clobbered.
      const fresh = storeState.get(entityType, entityId)
      const prevAll = (fresh?.[field] as Record<string, ChoiceSelections> | undefined) ?? {}
      const patch = {
        [field]: { ...prevAll, [itemSlug]: next }
      } as Partial<EntityForType<T>>
      runWrite(() => storeState.update(entityType, entityId, patch, LIVE_SHEET_MANUAL))
    },
    [storeState, entityType, entityId, itemSlug, field]
  )

  return { selections, setSelections }
}
