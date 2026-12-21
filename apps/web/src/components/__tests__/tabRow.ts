import { within } from '@testing-library/react'

/**
 * A `Tabs` row by its name. The kit draws the `role="tablist"` in the row's
 * shadow root, which Testing Library's role queries do not enter, so a test
 * reaches the row through its host, `st-tab-list`, whose tabs are its own
 * children (`within(tabRow('Play')).getAllByRole('tab')`).
 */
export function tabRow(name: string): HTMLElement {
  // The row whose shadow root holds the tablist of that accessible name.
  const row = [...document.querySelectorAll<HTMLElement>('st-tab-list')].find(
    list =>
      list.shadowRoot !== null &&
      within(list.shadowRoot as ParentNode as HTMLElement).queryByRole('tablist', { name }) !== null
  )
  if (!row) throw new Error(`No tab row named "${name}"`)
  return row
}

/** Whether any `Tabs` row is on the page. */
export const hasTabRow = (): boolean =>
  document.querySelector('[role="tablist"], st-tab-list') !== null
