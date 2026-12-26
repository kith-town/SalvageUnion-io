import { Check } from 'lucide-react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { iconSize, space } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { FOCUS_RING } from './interaction'
import { ITEM, ITEM_LABEL, SEPARATOR, TRIGGER, TRIGGER_CAPS } from './menuLook'

/**
 * MenuParts — a menu's parts, drawn by this site and run by the kit: the
 * masthead's trigger, a row, a choice and the rule between groups
 * (`menuLook.ts`). `HeaderMenu` and `ConditionMenu` stand in `kithtown/ui`'s
 * `st-menu` (`containers/KitMenu.tsx`), `AccountMenu` in its
 * `st-account-menu`, both in their `native` mode. The element gives the trigger its `aria-haspopup` and
 * `aria-expanded`, wraps the rows in its `role="menu"` panel, and runs the
 * keys (arrows, Home, End, typeahead, Enter, Space, Escape) and focus; a row
 * does what its click does.
 */

/** An `<hr>`, drawn as HeaderMenu's rule rather than the browser's. */
const RULE = { ...SEPARATOR, border: 'none' } satisfies CSSProperties

type MenuTriggerProps = Omit<ComponentProps<'button'>, 'type' | 'slot' | 'style' | 'aria-label'> & {
  /** Its accessible name; without one, the text it holds. */
  label?: string | undefined
}

/** A menu's button, in the element's `trigger` slot: the bar's look, or the caller's own `className`. */
export function MenuTrigger({ label, className, children, ...button }: MenuTriggerProps) {
  const own = className !== undefined
  return (
    <button
      {...button}
      type="button"
      slot="trigger"
      className={own ? className : cn('su-header-menu-trigger', FOCUS_RING, TRIGGER_CAPS)}
      style={own ? undefined : TRIGGER}
      aria-label={label}
    >
      {children}
    </button>
  )
}

type MenuRowProps = {
  children: ReactNode
  /** What choosing it does. Omit for an inert row: reached, and says so, but does nothing. */
  onSelect?: (() => void) | undefined
  /** `danger` for a row that destroys something (Delete…). */
  tone?: 'danger' | undefined
  /** A quieter second line, after the label. */
  hint?: ReactNode
}

/** One row: the element highlights it (`data-highlighted`) and moves focus to it. */
export function MenuRow({ children, onSelect, tone, hint }: MenuRowProps) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the menu element handles Enter and Space, then clicks the row
    <div
      role="menuitem"
      tabIndex={-1}
      className={cn('su-header-menu-item', tone === 'danger' && 'su-header-menu-item--danger')}
      style={ITEM}
      aria-disabled={onSelect === undefined || undefined}
      onClick={onSelect}
    >
      <span style={ITEM_LABEL}>{children}</span>
      {hint}
    </div>
  )
}

const CHOICE = {
  alignItems: 'center',
  gap: space[8],
  justifyContent: 'space-between',
  padding: ITEM.padding,
  userSelect: 'none'
} satisfies CSSProperties

/** One of a menu's exclusive choices: the one it is in is ticked. */
export function MenuRadioRow({
  children,
  checked,
  onSelect
}: {
  children: ReactNode
  checked: boolean
  onSelect: () => void
}) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the menu element handles Enter and Space, then clicks the row
    <div
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      className="su-header-menu-item"
      style={CHOICE}
      onClick={event => {
        // The card or row it stands in has a press of its own.
        event.stopPropagation()
        onSelect()
      }}
    >
      <span style={ITEM_LABEL}>{children}</span>
      {checked && <Check aria-hidden="true" size={iconSize.compact} />}
    </div>
  )
}

/** The rule between two groups of rows. */
export function MenuSeparator() {
  return <hr style={RULE} />
}
