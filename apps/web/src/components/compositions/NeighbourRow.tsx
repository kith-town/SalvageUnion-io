import type { ElementType } from 'react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { entityRef } from 'salvageunion-reference'
import { cn } from '../../lib/cn'
import { InlineRef } from '../atoms/InlineRef'
import { SlabSection } from '../containers/SlabSection'
import { Mention } from '../entity/forms/Mention'

export type Neighbour = {
  label: string
  entities: readonly RefMetaEntity[]
  /** A neighbour that is no entity (a chapter): its name and page, linked plain. */
  links?: readonly { name: string; href: string }[]
  /** The forward side (Next): its cut-out sits at its end. */
  end?: boolean
}

/**
 * NeighbourRow — an ability's Preceding and Next in its tree, an entity's in
 * its listing, a chapter's in the Contents. Two half-width strips side by side where there is room
 * (stacked where there is not), each only its cut-out: the relation and the
 * neighbour's name, linked, with no body under it. The forward side's cut-out
 * sits at its end, so the pair reads back and forward. On the SRD the Page draws
 * it at its foot (`EntityPageFrame`'s `foot`).
 */
export function NeighbourRow({
  neighbours,
  as
}: {
  neighbours: readonly Neighbour[]
  as?: ElementType
}) {
  const shown = neighbours.filter(
    ({ entities, links }) => entities.length > 0 || (links?.length ?? 0) > 0
  )
  if (shown.length === 0) return null
  return (
    <div className="su-grid su-entity-page__neighbour-row">
      {shown.map(({ label, entities, links, end }) => (
        <SlabSection
          key={label}
          as={as}
          title={
            <>
              {/* The cut-out's line trims plain spaces: a fixed one keeps the gap. */}
              {label}:{'\u00a0'}
              {entities.map((entity, index) => (
                <span key={entity.id}>
                  {index > 0 && ', '}
                  <Mention entityRef={entityRef(entity)} goes>
                    {entity.name}
                  </Mention>
                </span>
              ))}
              {links?.map(link => (
                <InlineRef key={link.href} href={link.href}>
                  {link.name}
                </InlineRef>
              ))}
            </>
          }
          page
          className={cn('su-entity-page__section', end && 'su-entity-page__section--end')}
        />
      ))}
    </div>
  )
}
