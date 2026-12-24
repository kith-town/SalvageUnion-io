import type { ReactNode } from 'react'
import type { RefAbility } from 'salvageunion-reference'
import { AbilityTrack, SlabSection } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'
import type { AbilityEntry, AbilityTreeGroup } from '../sheet/pilotSheet.model'

/**
 * One tree on its track under a slab naming it, as the class page draws it
 * (`ClassAbilityTree`, R48): each ability its Mini, the taken ones in ink with
 * their rules, the rest outlined rows, in Read and Edit alike.
 */
export function TreeTrack({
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
