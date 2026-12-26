import type { ReactNode } from 'react'
import { createElement, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cn } from '../../lib/cn'

/**
 * KitMenu — a menu this site draws and the kit runs: `kithtown/ui`'s `st-menu`
 * in its `native` mode, around our own trigger (a button with
 * `slot="trigger"`) and rows (`MenuRow`, `MenuRadioRow`, `MenuSeparator`).
 * The element gives the trigger its ARIA and runs the menu-button pattern:
 * a press, Enter, Space or an arrow opens it; arrows, Home, End and typed
 * letters move between rows; choosing a row, Escape, Tab or a press outside
 * closes it, and a choice or Escape puts the focus back on the trigger. A press
 * outside only closes it: what it lands on (a row that is a door, a Remove) does
 * nothing.
 *
 * Its panel opens in the top layer, so no card clips it and it stands over an
 * open dialog; it flips above the trigger when there is no room below. The
 * paper it is drawn on is `.su-menu` (`styles/partials/menu.css`).
 *
 * Used by `HeaderMenu` and `ConditionMenu`, never by a screen itself.
 */

type KitMenuProps = {
  /** Names the menu. */
  label?: string | undefined
  /** The button that opens it, with `slot="trigger"`. */
  trigger: ReactNode
  /** A list of short choices, drawn narrower than a menu of commands. */
  choices?: boolean
  /** Flush to the trigger's end edge (the default), or its start. */
  align?: 'start' | 'end'
  /** The gap below the trigger, in px. */
  offset?: number
  onOpenChange?: ((open: boolean) => void) | undefined
  /** The rows, mounted only while it is open. */
  children: ReactNode
}

/** Loads the kit's element; a failed load (a stale deploy) is tried again on the next press. */
function define(): Promise<unknown> {
  return import('kithtown/ui/menu').catch(() => undefined)
}

/** A row that can be chosen; an inert one leaves the menu open. */
const CHOOSABLE = ':is([role="menuitem"], [role="menuitemradio"]):not([aria-disabled="true"])'

const defined = () => customElements.get('st-menu') !== undefined

export function KitMenu({
  label,
  trigger,
  choices = false,
  align = 'end',
  offset = 8,
  onOpenChange,
  children
}: KitMenuProps) {
  const [open, setOpen] = useState(false)
  const host = useRef<HTMLElement>(null)
  const changed = useRef(onOpenChange)
  useEffect(() => {
    changed.current = onOpenChange
  })

  useEffect(() => {
    void define()
    const element = host.current
    if (element === null) return
    // On the document on the way down, beside the kit's own listener: that one still
    // hears the click and closes the menu, and nothing below does.
    const outside = (event: Event) => {
      if (event.composedPath().includes(element)) {
        // A chosen row: the menu closes once its work is done, and that work may press
        // something itself (Import opens the file picker).
        const row = event.target instanceof Element && event.target.closest(CHOOSABLE)
        if (row) document.removeEventListener('click', outside, true)
        return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    const toggled = (event: Event) => {
      if (event.target !== element) return
      const next = (event as CustomEvent<{ open: boolean }>).detail.open
      if (next) document.addEventListener('click', outside, true)
      else document.removeEventListener('click', outside, true)
      const change = () => {
        setOpen(next)
        changed.current?.(next)
      }
      // The kit highlights a row as soon as the panel has drawn: the rows are there by then.
      // Closing waits its turn: the kit moves the focus off a row before the row goes.
      if (next) flushSync(change)
      else change()
    }
    // A press before the kit's code arrived (or after its chunk failed) loads it, then opens;
    // pressed again meanwhile, it still opens once.
    let waiting = false
    const pressed = (event: Event) => {
      if (defined() || !(event.target instanceof Element)) return
      const button = event.target.closest<HTMLElement>('[slot="trigger"]')
      if (button === null || waiting) return
      waiting = true
      void define().then(() => {
        waiting = false
        if (defined() && button.isConnected) button.click()
      })
    }
    element.addEventListener('st-toggle', toggled)
    element.addEventListener('click', pressed)
    return () => {
      element.removeEventListener('st-toggle', toggled)
      element.removeEventListener('click', pressed)
      document.removeEventListener('click', outside, true)
    }
  }, [])

  return createElement(
    'st-menu',
    {
      ref: host,
      native: true,
      class: cn('su-menu', choices && 'su-menu--choices'),
      label,
      align,
      offset
    },
    trigger,
    open ? children : null
  )
}
