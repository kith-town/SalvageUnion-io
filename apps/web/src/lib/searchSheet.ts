/** The narrow bar's search button (`MobileSearchDialog`), drawn or not. */
const TRIGGER = '.su-mobile-search__trigger'

/**
 * Opens the search sheet over the page, where it is; false where the page has
 * no button for it. Its island wakes on the pointer and plays the press back
 * (`runtime/interaction.ts`). One already open stays.
 */
export function openSearchSheet(doc: Document = document): boolean {
  const trigger = doc.querySelector<HTMLElement>(TRIGGER)
  if (!trigger) return false
  if (trigger.getAttribute('aria-expanded') === 'true') return true
  trigger.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  trigger.click()
  return true
}
