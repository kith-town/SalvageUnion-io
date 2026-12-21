/**
 * actionRow — what one actions row draws, shared by Play's board
 * (`PlayActionRow`) and a Live Sheet's Actions list (`SheetActions`), so the
 * two never disagree (R65).
 *
 *  - Its head is the action with the owner's picks and the crawler's Tech
 *    Level applied (R60: a Custom Sniper Rifle with High Calibre Rounds at
 *    Tech 4 reads DMG 6 SP), less the chips a row has no use for.
 *  - Its text is the action's effect alone (`actionEffect`): no setup, no
 *    on-choose text, no flavour.
 *  - Its picks are named, and a pick that gives you something to do at the
 *    table says so in its own line.
 *  - It names its source (`actionSource`): an action has no page, so the row
 *    Peeks and opens the ability, item or chassis it comes from.
 */

import type { EntityModel, RefObjectContentBlock } from 'salvageunion-reference'
import { entityRef, toEntityModel } from 'salvageunion-reference'
import type { ActionPick } from './actionEffect'
import { actionEffect, actionPicks } from './actionEffect'
import type { PlayAction } from './actionList'
import { actionSource } from './actionList'

/** A trait chip that says where an action comes from, which its row's band already says. */
const SOURCE_TRAIT = /^pilot equipment$/i

export type ActionRow = {
  model: EntityModel
  /** The effect's blocks, then one labelled line per pick that has its own text. */
  effect: RefObjectContentBlock[]
  /** The effect's first paragraph, for a closed row's one short line. */
  summary: string | undefined
  picks: ActionPick[]
}

export type ActionRowOptions = {
  /** The pilot's crawler Tech Level: an item's action scales with it (Custom Sniper Rifle damage). */
  techLevel?: number | undefined
  /** Play's live count: the Uses chip reads what is left of them ("4/5"), as the sheet's row does. */
  uses?: { left: number; max: number } | null | undefined
}

export function actionRow(pa: PlayAction, { techLevel, uses }: ActionRowOptions = {}): ActionRow {
  const selections = pa.choices?.selections
  const base = toEntityModel(
    pa.action,
    {
      ...(selections ? { selections } : {}),
      ...(techLevel !== undefined ? { techLevel } : {})
    },
    pa.choices ? { choices: pa.choices.from } : undefined
  )
  const picks = pa.choices ? actionPicks(pa.choices.from, pa.choices.selections) : []
  // A chassis ability's text names its chassis by a token (`[(CHASSIS)]`): the
  // row reads the chassis's own name, in the short line and the whole effect.
  const named = (text: string) =>
    pa.kind === 'chassis' ? text.replaceAll('[(CHASSIS)]', pa.ownerName) : text
  const own = actionEffect(pa.action).map(block =>
    typeof block.value === 'string' && block.value.includes('[(CHASSIS)]')
      ? { ...block, value: named(block.value) }
      : block
  )
  const effect: RefObjectContentBlock[] = [
    ...own,
    ...picks.flatMap((pick): RefObjectContentBlock[] =>
      pick.text ? [{ type: 'list-item', label: pick.label, value: pick.text }] : []
    )
  ]
  const first = effect.find(block => typeof block.value === 'string')
  const summary =
    first && typeof first.value === 'string'
      ? first.label
        ? `${first.label}: ${first.value}`
        : first.value
      : undefined
  const source = actionSource(pa)
  return {
    model: {
      ...base,
      ...(source ? { ref: entityRef(source) } : {}),
      traits: base.traits
        .filter(trait => !SOURCE_TRAIT.test(trait.name))
        .map(trait =>
          uses && trait.name.toLowerCase() === 'uses'
            ? { ...trait, param: `${uses.left}/${uses.max}` }
            : trait
        ),
      prose: effect
    },
    effect,
    summary,
    picks
  }
}
