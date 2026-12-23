import type { ChipContext, EntityModel } from 'salvageunion-reference'
import { tokenChips } from 'salvageunion-reference'
import { Chips } from './Chips'
import { chipCount } from './chipSet'
import { traitTags } from './tagItems'
import { tokenChipSet } from './tokenChipSet'

/**
 * A contentful Mini's facts and traits (range, damage, traits) as a strip of
 * their own, for a host that draws the entity's text without its head (Play's
 * open action). Its type and cost are the host's to say.
 */
export function TokenChips({ model, context }: { model: EntityModel; context: ChipContext }) {
  const { set } = tokenChipSet(tokenChips(model, context, { contentful: true }), undefined)
  const own = { ...set, durations: [], tags: traitTags(model.traits) }
  return chipCount(own) === 0 ? null : <Chips chips={own} size="mini" linkable />
}
