import { X } from 'lucide-react'
import type { TechLevel } from '../../lib/listingGroups'
import { tlName } from '../../lib/listingGroups'
import type { useListingFilters } from '../../lib/useListingFilters'
import { islandsCopy } from '../../messages/components-islands'
import { Button, tokens } from '../index'
import { shortSource, tlButtonLabel } from './ListingRail'

/** The orders a listing's status line offers. */
export type ListingOrder = 'book' | 'az' | 'tl'

const ORDER_WORDS = {
  book: islandsCopy('backToBookOrder'),
  az: islandsCopy('backToAzOrder'),
  tl: islandsCopy('backToTechLevelOrder')
} as const

/** One active filter, as a Compact Button that removes it (its ✕ the line's Size). */
function FilterToken({
  label,
  name,
  onRemove
}: {
  label: string
  name: string
  onRemove: () => void
}) {
  return (
    <Button size="compact" aria-label={islandsCopy('remove', { name })} onClick={onRemove}>
      {label}
      <X aria-hidden="true" size={tokens.iconSize.compact} />
    </Button>
  )
}

/**
 * What a listing is filtered by, on its rail's status line after the count
 * (`ListingRail`'s `status`): Clear all, then a token per filter that removes it.
 * The listing's other order (the book's, or back to its own) ends the line, so the listing
 * holds one reserved line above its results, not two, and Clear all holds
 * still as filters and sorts come and go.
 */
export function ListingFilterStatus({
  techLevels,
  filters,
  filtered = true,
  backTo
}: {
  /** Every Tech Level the listing offers, in the book's order. */
  techLevels: readonly TechLevel[]
  filters: ReturnType<typeof useListingFilters>
  /** Something is filtered: its tokens and Clear all are drawn. */
  filtered?: boolean
  /** The order on offer: the book's, or the listing's own (`az`, `tl`) while it reads as the book does. */
  backTo?: ListingOrder | undefined
}) {
  return (
    <>
      {filtered && <FilterTokens techLevels={techLevels} filters={filters} />}
      {backTo && (
        <span className="su-rail__order">
          <ListingOrderButton filters={filters} backTo={backTo} />
        </span>
      )}
    </>
  )
}

/** The listing's other order, a press away: on the status line, and in a phone's View menu. */
export function ListingOrderButton({
  filters,
  backTo,
  size = 'compact'
}: {
  filters: ReturnType<typeof useListingFilters>
  backTo: ListingOrder
  size?: 'compact' | 'full'
}) {
  return (
    <Button
      variant={size === 'full' ? undefined : 'ghost'}
      size={size}
      onClick={backTo === 'book' ? filters.sortAsBook : filters.clearSort}
    >
      {ORDER_WORDS[backTo]}
    </Button>
  )
}

function FilterTokens({
  techLevels,
  filters
}: {
  techLevels: readonly TechLevel[]
  filters: ReturnType<typeof useListingFilters>
}) {
  return (
    <>
      <Button variant="ghost" size="compact" onClick={filters.clear}>
        {islandsCopy('clearAll')}
      </Button>
      {[...filters.techLevelFilters].map(key => {
        const level = techLevels.find(tl => String(tl) === key)
        if (level == null) return null
        return (
          <FilterToken
            key={key}
            label={typeof level === 'number' ? islandsCopy('tl2', { level }) : tlButtonLabel(level)}
            name={tlName(level)}
            onRemove={() => filters.toggleTechLevel(level)}
          />
        )
      })}
      {filters.source && (
        <FilterToken
          label={shortSource(filters.source)}
          name={`source ${filters.source}`}
          onRemove={() => filters.setSource('')}
        />
      )}
      {filters.tree && (
        <FilterToken
          label={filters.tree}
          name={`tree ${filters.tree}`}
          onRemove={() => filters.setTree('')}
        />
      )}
      {filters.trait && (
        <FilterToken
          label={filters.trait}
          name={`trait ${filters.trait}`}
          onRemove={() => filters.setTrait('')}
        />
      )}
      {filters.range && (
        <FilterToken
          label={filters.range}
          name={`range ${filters.range}`}
          onRemove={() => filters.setRange('')}
        />
      )}
      {filters.action && (
        <FilterToken
          label={filters.action}
          name={`action ${filters.action}`}
          onRemove={() => filters.setAction('')}
        />
      )}
      {filters.weapons && (
        <FilterToken
          label={islandsCopy('weaponsOnly')}
          name={islandsCopy('weaponsOnly').toLowerCase()}
          onRemove={() => filters.setWeapons(false)}
        />
      )}
      {filters.slots && (
        <FilterToken
          label={islandsCopy('slotsUpToName', { count: filters.slots })}
          name={islandsCopy('slotsUpToName', { count: filters.slots }).toLowerCase()}
          onRemove={() => filters.setSlots('')}
        />
      )}
      {filters.name && (
        <FilterToken
          label={`“${filters.name}”`}
          name={islandsCopy('nameFilter')}
          onRemove={() => filters.setName('')}
        />
      )}
    </>
  )
}
