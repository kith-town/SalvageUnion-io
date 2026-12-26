import { roving } from 'kithtown/ui/roving'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'

/**
 * Exactly-one pickers whose options are CARDS — an entity card, a select-mode Compact or Box —
 * on the kit's `roving`, which gives them the radio pattern's one tab stop
 * (the checked card) and its arrow keys; here the card they land on is checked,
 * and Space checks the focused one. The kit's `st-radio` holds a real
 * `<input type="radio">` and its label, which a whole card cannot be.
 *
 * Each card keeps its own select callback and its own `selected`, as every
 * picker already passes them: a press calls the callback directly (so a picker
 * whose second press clears its pick still can), and an arrow key reaches it
 * through the group, which looks the landed-on card's callback up.
 */

type Registry = {
  /** Each mounted card's select callback. */
  selects: Map<Element, () => void>
  /** A card became the checked one, or stopped being it: the tab stop follows. */
  setChecked: (change: (current: Element | null) => Element | null) => void
}

const RadioCardContext = createContext<Registry | null>(null)

const RADIO = '[role="radio"]'

type RadioCardGroupProps = {
  /** Names the group. */
  label: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}

/** The `role="radiogroup"` around a picker's `RadioCard`s, at any depth. */
export function RadioCardGroup({ label, className, style, children }: RadioCardGroupProps) {
  const group = useRef<HTMLDivElement>(null)
  const [checked, setChecked] = useState<Element | null>(null)
  const [selects] = useState(() => new Map<Element, () => void>())
  const registry = useMemo(() => ({ selects, setChecked }), [selects])

  // The tab stop is the checked card, or the first where none is.
  useLayoutEffect(() => {
    const row = group.current
    if (row === null) return
    for (const card of row.querySelectorAll<HTMLElement>(RADIO))
      card.tabIndex = card === checked ? 0 : -1
    return roving(row, RADIO)
  }, [checked])

  // The kit has moved the focus by now: the card it landed on is checked.
  const moved = (event: KeyboardEvent) => {
    const card = document.activeElement
    if (!event.defaultPrevented || card === null || card.contains(event.target as Node)) return
    if (card.getAttribute('aria-checked') !== 'true') selects.get(card)?.()
  }

  return (
    <RadioCardContext.Provider value={registry}>
      <div
        ref={group}
        role="radiogroup"
        aria-label={label}
        className={className}
        style={style}
        onKeyDown={moved}
      >
        {children}
      </div>
    </RadioCardContext.Provider>
  )
}

type RadioCardProps = {
  selected: boolean
  onSelect: () => void
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  /** The card fills its parent's height: `data-fill` on the card (a `Box`'s `fill`). */
  fill?: boolean
  children: ReactNode
}

/**
 * One card in a `RadioCardGroup`: a `<div role="radio">` with `aria-checked`
 * from `selected`. Outside a group it is still a radio, without the arrow keys.
 */
export function RadioCard({
  selected,
  onSelect,
  className,
  style,
  'aria-label': ariaLabel,
  fill = false,
  children
}: RadioCardProps) {
  const card = useRef<HTMLDivElement>(null)
  const group = useContext(RadioCardContext)

  useLayoutEffect(() => {
    const element = card.current
    if (!group || element === null) return
    group.selects.set(element, onSelect)
    return () => {
      group.selects.delete(element)
    }
  }, [group, onSelect])

  useLayoutEffect(() => {
    const element = card.current
    if (!group || !selected || element === null) return
    group.setChecked(() => element)
    return () => group.setChecked(current => (current === element ? null : current))
  }, [group, selected])

  return (
    // biome-ignore lint/a11y/useSemanticElements: a whole card, with controls and headings of its own, is no input's label
    <div
      ref={card}
      role="radio"
      aria-checked={selected}
      aria-label={ariaLabel}
      // In a group the tab stop is the group's to set.
      tabIndex={group ? -1 : 0}
      className={className}
      style={style}
      data-fill={fill || undefined}
      onClick={onSelect}
      onKeyDown={event => {
        if (event.key !== ' ' || event.target !== event.currentTarget) return
        event.preventDefault()
        onSelect()
      }}
    >
      {children}
    </div>
  )
}
