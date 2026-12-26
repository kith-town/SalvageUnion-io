import type { ReactNode } from 'react'
import type { RefAbility } from 'salvageunion-reference'
import { getEntitySlug } from 'salvageunion-reference'
import { itemHref } from '../lib/entityHref'
import type { TreeTrack } from './index'
import { AbilityTrack, Entity } from './index'

/**
 * The tree's slab names the kind, so its Compacts drop the type stamp; each keeps
 * its tier numeral in its band, as it reads everywhere else.
 */
const OMIT_KIND = ['kind'] as const

const abilityHref = (ability: RefAbility) => itemHref('abilities', getEntitySlug(ability))

/**
 * A tree's Abilities on its track (the UI library's `AbilityTrack`), in tree
 * order, each a real same-tab link to the ability's page that Peeks the full
 * ability on hover, focus or a long press. Its tier (EDL E12: Core orange,
 * Advanced and Hybrid rust, Legendary pink) is the hue of its track, its
 * numeral before its name.
 *
 * Each is a Compact, the listing row's shape, on the class page's trees and the
 * abilities listing alike.
 */
export function ReferenceAbilityTrack({
  abilities,
  track,
  titleAs,
  rules
}: {
  abilities: readonly RefAbility[]
  track: TreeTrack
  /** Each Ability's title element. */
  titleAs?: 'h3'
  /** What opens in place under each Ability (a class page's rules, r5 E5). */
  rules?: (ability: RefAbility) => ReactNode
}) {
  return (
    <AbilityTrack
      abilities={abilities}
      track={track}
      renderAbility={ability => (
        <>
          <Entity
            size="compact"
            entity={ability}
            mode={{ kind: 'link', href: abilityHref(ability) }}
            omit={OMIT_KIND}
            lead
            factLine
            peek
            titleAs={titleAs}
            wholeName
          />
          {rules?.(ability)}
        </>
      )}
    />
  )
}
