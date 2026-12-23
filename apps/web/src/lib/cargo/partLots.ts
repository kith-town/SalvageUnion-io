/**
 * Parts as cargo (Core Book pp.246-249): a System or Module off its Mech is a
 * lot of its Salvage Value in Slots that remembers which part it is, so it can
 * be repaired and fitted again. A Damaged one may not be mounted until it is
 * repaired (p.249). A lot with no `part` (a Chassis, goods, one stored before
 * parts were remembered) moves and breaks down as it always has.
 */

import { addCopy, copyKeys, removeCopy } from 'game-domain/itemCopies'
import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { makeUnitLot } from 'game-domain/schemas/cargoLot'
import type { Mech } from 'game-domain/schemas/mech'
import { nameToSlug } from 'salvageunion-reference'
import { isNumericTechLevel } from 'salvageunion-reference/rules'
import type { MechItem } from '../rules/mechItems'
import { resolveModule, resolveSystem } from '../rules/mechItems'

/** The part a lot is. */
export type LotPart = NonNullable<CargoLot['part']>

const DAMAGED = ' (Damaged)'

/** The reference System or Module, or null when the data no longer holds it. */
export function partEntity(part: Pick<LotPart, 'kind' | 'slug'>): MechItem | null {
  return part.kind === 'system' ? resolveSystem(part.slug) : resolveModule(part.slug)
}

/** A System or Module as a lot, or null when the reference does not hold it. */
export function partLot(part: LotPart): CargoLot | null {
  const item = partEntity(part)
  if (item === null) return null
  const tl = item.techLevel
  return {
    ...makeUnitLot(part.damaged ? `${item.name}${DAMAGED}` : item.name, {
      cat: 'SYSTEM',
      units: Math.max(1, item.salvageValue),
      ...(typeof tl === 'number' && isNumericTechLevel(tl) ? { tl } : {})
    }),
    part
  }
}

/** The part a printed name is, for a lot to remember; none for a Chassis or a name the reference lacks. */
export function partNamed(
  kind: 'chassis' | LotPart['kind'],
  name: string,
  damaged: boolean
): { part?: LotPart } {
  if (kind === 'chassis') return {}
  const part = { kind, slug: nameToSlug(name) }
  return partEntity(part) === null ? {} : { part: { ...part, ...(damaged ? { damaged } : {}) } }
}

/** One installed copy as a lot, its condition and picked options with it; null for a Destroyed or unknown one. */
export function lotOfInstalled(
  mech: Pick<
    Mech,
    'systems' | 'modules' | 'systemConditions' | 'moduleConditions' | 'itemUses' | 'itemChoices'
  >,
  kind: LotPart['kind'],
  index: number
): CargoLot | null {
  const slugs = kind === 'system' ? mech.systems : mech.modules
  const slug = slugs[index]
  const key = copyKeys(slugs)[index]
  if (slug === undefined || key === undefined) return null
  const condition = (kind === 'system' ? mech.systemConditions : mech.moduleConditions)?.[key]
  if (condition === 'destroyed') return null
  const choices = mech.itemChoices?.[slug]
  return partLot({
    kind,
    slug,
    ...(condition === 'damaged' ? { damaged: true } : {}),
    ...(choices === undefined ? {} : { choices })
  })
}

/** A Damaged part's lot once repaired: Intact, and named so. */
export function repairedLot(lot: CargoLot): CargoLot {
  if (lot.part === undefined) return lot
  const { damaged: _repaired, ...part } = lot.part
  const name = lot.name.endsWith(DAMAGED) ? lot.name.slice(0, -DAMAGED.length) : lot.name
  return { ...lot, name, part }
}

/**
 * The fields a Mech writes to mount a part, last on its list. The options picked
 * on another copy there stand; with none, any left by a part since gone do not.
 */
export function mountPart(mech: Mech, part: LotPart): Partial<Mech> {
  const { kind, slug, choices } = part
  const { [slug]: standing, ...others } = mech.itemChoices ?? {}
  const beside = (kind === 'system' ? mech.systems : mech.modules).includes(slug)
  return {
    ...addCopy(mech, kind, slug),
    ...(beside || (choices ?? standing) === undefined
      ? {}
      : { itemChoices: { ...others, ...(choices === undefined ? {} : { [slug]: choices }) } })
  }
}

/** How many copies of a part are on the Mech: fewer than its Fit or craft left, and one has gone since. */
export const copiesOf = (
  mech: Pick<Mech, 'systems' | 'modules'>,
  { kind, slug }: Pick<LotPart, 'kind' | 'slug'>
): number => (kind === 'system' ? mech.systems : mech.modules).filter(s => s === slug).length

/** Where a copy of a part is on its list: the `copy`th of them, or the last; undefined with none. */
export function placeOf(mech: Mech, { kind, slug }: LotPart, copy?: number): number | undefined {
  const slugs = kind === 'system' ? mech.systems : mech.modules
  const places = slugs.flatMap((each, at) => (each === slug ? [at] : []))
  return copy === undefined ? places.at(-1) : places[copy - 1]
}

/** The fields that take a copy of a part back off (`placeOf`), or null when it is not mounted. */
export function unmountPart(mech: Mech, part: LotPart, copy?: number): Partial<Mech> | null {
  const at = placeOf(mech, part, copy)
  return at === undefined ? null : removeCopy(mech, part.kind, at)
}

/**
 * A lot's part as it stands on the Mech now (its last copy, or the one at `index`), in that lot; null
 * once it is Destroyed or gone. Beside another copy the options on the Mech are
 * that one's (they are kept by slug), so the lot's own come back with it.
 */
export function lotAsMounted(
  mech: Mech,
  lot: CargoLot,
  index = lot.part && placeOf(mech, lot.part)
): CargoLot | null {
  if (lot.part === undefined || index === undefined) return null
  const { kind, choices } = lot.part
  const now = lotOfInstalled(mech, kind, index)
  if (now?.part === undefined) return null
  const alone = copiesOf(mech, lot.part) < 2
  const { choices: picked, ...part } = now.part
  const own = alone ? picked : choices
  return { ...now, id: lot.id, part: { ...part, ...(own === undefined ? {} : { choices: own }) } }
}
