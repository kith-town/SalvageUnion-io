/**
 * `EntitySearcher`'s selection rail: what is already chosen, as Minis, with
 * the budgets and the picker's own actions. Never over the results: on a wide
 * screen it is the column right of the focused Card; on a narrow one it is a
 * bar at the foot of the picker whose disclosure opens the chosen list above
 * it.
 */

import { ChevronDown, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { EntitySchemaName } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { borderWidth, iconSize, space, themed } from '../../design/tokens'
import { useDisclosure } from '../../lib/useDisclosure'
import { compositionsCopy } from '../../messages/components-compositions'
import { Button } from '../atoms/Button'
import { Slab } from '../atoms/Slab'
import { Text } from '../atoms/Text'
import { Entity } from '../entity/Entity'
import { BudgetChips } from './EntitySearcherBudget'
import { chevronStyle } from './entitySearcherChrome'
import type { BudgetConfig, EntityLike, PoolEntity } from './entitySearcherTypes'

/**
 * A polite live-region message that speaks only when `message` CHANGES — the
 * count the user just altered, never the one the picker opened with (a live
 * region's initial content is not news). The ref, not a mount flag, is what
 * keeps StrictMode's double-run effect from announcing on open.
 */
function useAnnouncement(message: string): string {
  const [spoken, setSpoken] = useState('')
  const last = useRef(message)
  useEffect(() => {
    if (last.current === message) return
    last.current = message
    setSpoken(message)
  }, [message])
  return spoken
}

/**
 * The polite live region that speaks the chosen count when it changes. Not in
 * the rail: on a phone the rail is hidden while one entity's Card fills the
 * picker, and that is exactly when ADD changes the count.
 */
export function SelectionStatus({ message }: { message: string }) {
  const announcement = useAnnouncement(message)
  return (
    <span role="status" aria-live="polite" className="su-sr-only">
      {announcement}
    </span>
  )
}

type RailEntry = {
  entity: PoolEntity
  /** The stored ref, as the caller holds it (toggle mode removes by ref). */
  ref: string
  /** Position in `selected` (count mode removes by index). */
  index: number
  copy: number
  total: number
}

/** `selected`, resolved by `idOf` against the whole collection (not the
 * filtered pool), with each duplicate numbered — "copy 2 of 3". Unresolvable
 * refs drop out. */
function useRailEntries(
  schema: EntitySchemaName,
  selected: string[],
  idOf: (item: EntityLike) => string,
  resolved?: readonly PoolEntity[]
): RailEntry[] {
  return useMemo(() => {
    if (resolved) {
      return resolved.map((entity, index) => ({
        entity,
        ref: idOf(entity),
        index,
        copy: index + 1,
        total: 1
      }))
    }
    const byId = new Map<string, PoolEntity>()
    for (const e of SalvageUnionReference.findAllIn(schema, () => true) as PoolEntity[]) {
      if (!byId.has(idOf(e))) byId.set(idOf(e), e)
    }
    const totals = new Map<string, number>()
    for (const ref of selected) totals.set(ref, (totals.get(ref) ?? 0) + 1)
    const seen = new Map<string, number>()
    return selected.flatMap((ref, index) => {
      const found = byId.get(ref)
      if (!found) return []
      const copy = (seen.get(ref) ?? 0) + 1
      seen.set(ref, copy)
      return [{ entity: found, ref, index, copy, total: totals.get(ref) ?? 1 }]
    })
  }, [schema, selected, idOf, resolved])
}

/**
 * The rail, a named region either way:
 *
 *   - wide — a column, always open: the heading and budgets pinned, the
 *     chosen Minis scrolling beneath, the actions pinned at the foot.
 *   - narrow — a bar at the foot: the heading IS a disclosure button, beside
 *     the budgets and the actions; open, the chosen list sits above the bar.
 *     It starts closed: on a small screen the results are the task, and each
 *     chosen entry in the list already wears its tick.
 *
 * A chosen Mini focuses that entry's Card (`onFocus`). In toggle and count
 * mode each has a Remove (✕); a single pick is replaced by picking another, so
 * it has none. Removing an entry hands focus to the entry now in its place, or to the heading once
 * the list is empty, so a keyboard user never lands on <body>; or, given `refocus`, to what it
 * names (a picker's search, r7 G6), so the next keys never press another Remove.
 */
export function SelectionRail({
  wide,
  name,
  chosenLabel,
  schema,
  selected,
  resolved,
  idOf,
  budget,
  mode,
  onToggle,
  onRemove,
  refocus,
  onFocus,
  actions
}: {
  wide: boolean
  name?: string
  chosenLabel: string
  schema: EntitySchemaName
  selected: string[]
  /** The chosen list already resolved, shown instead of `selected` (a picker
   * over several collections); its entries are not removed here. */
  resolved?: readonly PoolEntity[]
  idOf: (item: EntityLike) => string
  budget?: BudgetConfig | BudgetConfig[]
  mode: 'toggle' | 'count' | 'single'
  onToggle?: (ref: string) => void
  onRemove?: (index: number) => void
  /** Where focus goes after a Remove, in place of the next entry's ✕. */
  refocus?: (() => HTMLElement | null) | undefined
  onFocus: (ref: string) => void
  actions?: ReactNode
}) {
  const budgets = budget ? (Array.isArray(budget) ? budget : [budget]) : []
  const entries = useRailEntries(schema, selected, idOf, resolved)
  const list = useDisclosure()
  const expanded = wide || list.open
  const headingId = useId()
  const headingRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const removeRefs = useRef<Array<HTMLButtonElement | null>>([])
  const pendingFocus = useRef<{ position: number; length: number } | null>(null)
  const chosen = chosenLabel.toLowerCase()
  const removable =
    !resolved && mode !== 'single' && Boolean(mode === 'count' ? onRemove : onToggle)

  // The Remove button that had focus has just unmounted. Move focus once the
  // caller's `selected` has actually SHRUNK — so a caller that applies the
  // change asynchronously is still covered, and one that refuses it (or adds
  // something in the meantime) never has focus yanked later. A layout effect,
  // so focus moves before paint rather than resting on <body> for a frame.
  useLayoutEffect(() => {
    const pending = pendingFocus.current
    if (!pending || entries.length === pending.length) return
    pendingFocus.current = null
    if (entries.length > pending.length) return
    const next = removeRefs.current[Math.min(pending.position, entries.length - 1)]
    ;(refocus?.() ?? next ?? toggleRef.current ?? headingRef.current)?.focus()
  }, [entries, refocus])

  function remove(entry: RailEntry, position: number) {
    pendingFocus.current = { position, length: entries.length }
    if (mode === 'count') onRemove?.(entry.index)
    else onToggle?.(entry.ref)
  }

  // The heading says how many are chosen, `Installed · 6`, and whose they are
  // on a line of its own, so the count never reads as part of the name (r6 E8).
  const heading = compositionsCopy('chosenCount', { label: chosenLabel, count: entries.length })
  const whose = name ? <Text variant="note">{name}</Text> : null

  const listNode = (
    <div id={list.panelId} hidden={!expanded} className="su-searcher__rail-list" style={LIST_STYLE}>
      {entries.map((entry, position) => (
        // The ✕ is the Mini's last chip (C8): a Mini with
        // controls is a `div` whose name is the link, so no button nests in
        // it. The Tech level is the list's to say.
        <div
          key={`${entry.ref}#${entry.copy}`}
          data-testid="rail-entry"
          className="su-entity-mini-line"
          style={ENTRY_STYLE}
        >
          <Entity
            size="mini"
            context="loadout"
            entity={entry.entity}
            omit={RAIL_OMIT}
            mode={{ kind: 'link', onOpen: () => onFocus(entry.ref) }}
            controls={
              removable ? (
                <Button
                  ref={el => {
                    removeRefs.current[position] = el
                  }}
                  size="mini"
                  onClick={() => remove(entry, position)}
                  // Duplicates are legal in count mode, so each copy's button
                  // names its copy — three identical "Remove Ion Cannon" buttons
                  // are indistinguishable to a screen-reader user.
                  aria-label={
                    entry.total > 1
                      ? compositionsCopy('removeCopyOf', {
                          name: entry.entity.name,
                          copy: entry.copy,
                          total: entry.total
                        })
                      : compositionsCopy('remove', { name: entry.entity.name })
                  }
                >
                  <X aria-hidden="true" size={iconSize.mini} />
                </Button>
              ) : undefined
            }
          />
        </div>
      ))}
      {entries.length === 0 && (
        <Text variant="note">{compositionsCopy('nothingYet', { chosen })}</Text>
      )}
    </div>
  )

  const budgetNode = budgets.length > 0 && (
    <div className="su-searcher__budgets" style={BUDGET_ROW_STYLE}>
      <BudgetChips budgets={budgets} />
    </div>
  )

  if (wide) {
    return (
      <section aria-labelledby={headingId} className="su-searcher__rail" style={RAIL_STYLE}>
        <div style={HEAD_STYLE}>
          <Slab as="h2" id={headingId} ref={headingRef} tabIndex={-1} label={heading} flush />
          {whose}
          {budgetNode}
        </div>
        {listNode}
        {actions && <div style={ACTIONS_STYLE}>{actions}</div>}
      </section>
    )
  }

  return (
    <section aria-labelledby={headingId} className="su-searcher__rail" style={RAIL_STYLE}>
      {listNode}
      <div className="su-searcher__bar" style={BAR_STYLE}>
        <div style={BAR_HEADING_STYLE}>
          <Slab
            as="h2"
            id={headingId}
            flush
            label={heading}
            actions={
              // The fold, as a SlabSection's (R1): the Compact `iconOnly` ghost.
              <Button
                ref={toggleRef}
                variant="ghost"
                size="iconOnly"
                {...list.toggleProps}
                aria-label={
                  list.open
                    ? compositionsCopy('hideChosen', { label: chosenLabel.toLowerCase() })
                    : compositionsCopy('showChosen', { label: chosenLabel.toLowerCase() })
                }
              >
                <ChevronDown
                  aria-hidden="true"
                  size={iconSize.compact}
                  style={chevronStyle(list.open)}
                />
              </Button>
            }
          />
          {whose}
        </div>
        {budgetNode}
        {actions && <div style={BAR_ACTIONS_STYLE}>{actions}</div>}
      </div>
    </section>
  )
}

const RAIL_STYLE = { backgroundColor: themed.surface, color: themed.ink } satisfies CSSProperties

/** Wide: the heading over the budget chips, pinned above the list. */
const HEAD_STYLE = {
  display: 'flex',
  flexDirection: 'column',
  gap: space[8],
  padding: `${space[12]} ${space[16]}`,
  borderBottom: `${borderWidth.hairline} solid ${themed.ink20}`
} satisfies CSSProperties

/** Narrow: the disclosure, the at-a-glance budgets and the actions, on one
 * wrapping row. */
const BAR_STYLE = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: space[12],
  rowGap: space[6],
  padding: `${space[12]} ${space[16]}`
} satisfies CSSProperties
const BAR_HEADING_STYLE = { flex: '1 1 auto', minWidth: 0 } satisfies CSSProperties
const BAR_ACTIONS_STYLE = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[8],
  marginLeft: 'auto'
} satisfies CSSProperties

const BUDGET_ROW_STYLE = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: space[6]
} satisfies CSSProperties

/** No `display` here: the list is folded with the `hidden` attribute. */
const LIST_STYLE = { padding: `${space[12]} ${space[16]}` } satisfies CSSProperties
const ENTRY_STYLE = { marginBottom: space[6] } satisfies CSSProperties
/** The sidebar's Minis leave their Tech level to the list. */
const RAIL_OMIT = ['tech-level'] as const

const ACTIONS_STYLE = {
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  gap: space[8],
  padding: `${space[12]} ${space[16]}`,
  borderTop: `${borderWidth.hairline} solid ${themed.ink20}`
} satisfies CSSProperties
