import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { RefMetaEntity } from 'salvageunion-reference'
import { entityRef } from 'salvageunion-reference'
import { iconSize } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { InlineRef } from '../atoms/InlineRef'
import { Mention } from '../entity/forms/Mention'

export type Neighbour = {
  label: string
  entities: readonly RefMetaEntity[]
  /** A neighbour that is no entity (a chapter): its name and page, linked plain. */
  links?: readonly { name: string; href: string }[]
  /** The way back (Previous, Preceding): its chevron points left. */
  back?: boolean
  /** The forward side (Next): its chevron points right, at the row's end. */
  end?: boolean
}

/**
 * NeighbourRow — an ability's Preceding and Next in its tree, an entity's in
 * its listing, a chapter's in the Contents: quiet links on one line, the way
 * back at its start and the way on at its end, a chevron each in place of the
 * word (a screen reader hears the word). A relation with no direction
 * ("Granted by") says its name. On the SRD the Page draws it at its foot
 * (`EntityPageFrame`'s `foot`).
 */
export function NeighbourRow({ neighbours }: { neighbours: readonly Neighbour[] }) {
  const shown = neighbours.filter(
    ({ entities, links }) => entities.length > 0 || (links?.length ?? 0) > 0
  )
  if (shown.length === 0) return null
  return (
    <ul className="su-neighbours">
      {shown.map(({ label, entities, links, back, end }) => (
        <li key={label} className={cn(end && 'su-neighbours__end')}>
          {back && <ChevronLeft size={iconSize.compact} aria-hidden="true" />}
          <span className={cn((back || end) && 'su-sr-only')}>{label}: </span>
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
          {end && <ChevronRight size={iconSize.compact} aria-hidden="true" />}
        </li>
      ))}
    </ul>
  )
}
