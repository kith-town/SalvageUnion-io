/**
 * The keyboard back on an action's row as its resolve closes: on its Use, or
 * on its name where the action spent the last of what it costs and Use is off.
 */
export function focusActionRow(row: Element | null | undefined): void {
  const to =
    row?.querySelector<HTMLElement>('.su-play-act__use:not(:disabled)') ??
    row?.querySelector<HTMLElement>('a[href], button:not(:disabled)')
  to?.focus()
}
