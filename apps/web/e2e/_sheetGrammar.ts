import type { Page } from '@playwright/test'
import type { Finding } from './_findings'

/**
 * Hard rule R11, one Live Sheet grammar (ruleset §0, §1.2): the scan a sheet's
 * view is held to, Read or Edit, whichever kind it is (`design-walk.e2e.ts`).
 *
 * - `shell` — the page is `LiveSheet`'s (`main[data-variant]`), its chapter
 *   band's corner holds the sheet's actions, and on a sheet the viewer may
 *   write the band offers Edit (Done while it writes).
 * - `hero` — every kind is its dashboard (`.su-dash`) on the page, in Read and
 *   Edit alike, beside the `Strip` on the side half, or in one column under
 *   its row of counters (`PhoneStrip`).
 * - `read` — Read is typeset: no field, slider or stepper in the body but
 *   session state's (a vital's, `[data-vital]`), and no empty section's
 *   "nothing here" line.
 * - `remove` — in Edit every remove control in the body is the one
 *   `SheetRemoveButton` (a photo's own control aside).
 * - `aside` — what the unit carries is on its page, among its gear or on the
 *   Cargo tab, never on the side half.
 */

/** What an empty section says when Edit could fill it; Read leaves the section out. */
export const EMPTY_LINES = [
  'No abilities learned yet.',
  'Nothing carried.',
  'No systems installed.',
  'No modules installed.',
  'No weapons mounted.',
  'Hold empty.'
]

export type SheetGrammarFinding = { rule: string; detail: string }

/** What the scan is handed: the view's state and the words it holds a sheet to. */
export type SheetGrammarArgs = {
  edit: boolean
  emptyLines: readonly string[]
}

/**
 * The scan itself, run in the page (`page.evaluate` sends its source, so it
 * reads nothing from this module's scope: everything comes in its one argument).
 */
export function scanSheetGrammar({ edit, emptyLines }: SheetGrammarArgs): SheetGrammarFinding[] {
  const found: { rule: string; detail: string }[] = []
  const main = document.querySelector<HTMLElement>('main[data-variant]')
  if (!main) return [{ rule: 'shell', detail: 'no LiveSheet (`main[data-variant]`)' }]
  const kind = main.dataset.variant ?? '?'
  const band = main.querySelector('.su-chapter-band')
  // In one column the acts stand beside the name, in the head but not the band.
  const corner =
    band?.querySelector('.su-chapter-band__corner') ??
    main.querySelector('.su-sheet-head > .su-rail-acts')
  if (!corner) found.push({ rule: 'shell', detail: `${kind}: the band has no corner` })
  // One button: Edit, and Done while the sheet is in Edit.
  const toggle = [...(corner?.querySelectorAll('button') ?? [])].some(button =>
    ['Edit', 'Done'].includes(button.textContent?.trim() ?? '')
  )
  const writable = corner?.querySelector('[aria-label^="Share"]')
  if (writable && !toggle) {
    found.push({ rule: 'shell', detail: `${kind}: a writable sheet with no Edit` })
  }
  // Actions are the corner's, never the body's foot.
  const body = main.querySelector<HTMLElement>('.su-sheet-live-body')
  if (!body) return [...found, { rule: 'shell', detail: `${kind}: no sheet body` }]
  for (const b of body.querySelectorAll('button')) {
    const name = b.getAttribute('aria-label') ?? b.textContent ?? ''
    if (/^(Share|Delete)\b/.test(name.trim())) {
      found.push({ rule: 'shell', detail: `${kind}: "${name.trim()}" in the body` })
    }
  }

  if (
    !body.querySelector('.su-dash') ||
    !main.querySelector('.su-sheet-stats .su-mast, .su-counters')
  ) {
    found.push({ rule: 'hero', detail: `${kind}: no dashboard beside its strip` })
  }
  for (const held of main.querySelectorAll(
    '.su-sheet-stats :is([data-sheet-carried], [data-storage-side])'
  )) {
    const name = held.getAttribute('aria-label') ?? held.getAttribute('data-storage-side')
    found.push({ rule: 'aside', detail: `${kind}: carried things on the side half (${name})` })
  }

  if (!edit) {
    const fields = body.querySelectorAll(
      'input:not([type="hidden"]), textarea, select, [role="slider"], [contenteditable="true"]'
    )
    for (const f of fields) {
      if (f.closest('[data-vital]')) continue
      const name = f.getAttribute('aria-label') ?? f.getAttribute('name') ?? f.tagName
      found.push({ rule: 'read', detail: `${kind}: a field in Read (${name})` })
    }
    for (const b of body.querySelectorAll('button')) {
      const name = b.getAttribute('aria-label') ?? ''
      if (/^(Increase|Decrease) /.test(name) && !b.closest('[data-vital]')) {
        found.push({ rule: 'read', detail: `${kind}: a stepper in Read (${name})` })
      }
    }
    const text = body.innerText
    for (const line of emptyLines) {
      if (text.includes(line)) {
        found.push({ rule: 'read', detail: `${kind}: an empty section in Read ("${line}")` })
      }
    }
  } else {
    for (const b of body.querySelectorAll('button')) {
      const name = b.getAttribute('aria-label') ?? ''
      if (!/^Remove /.test(name) || /photo$/.test(name)) continue
      if (!b.classList.contains('su-sheet-item__remove')) {
        found.push({
          rule: 'remove',
          detail: `${kind}: "${name}" is not the one remove control`
        })
      }
    }
  }
  return found
}

export async function findSheetGrammar(page: Page, state: { edit: boolean }): Promise<Finding[]> {
  // The sheet loads its record after the route settles: wait for its opening.
  await page
    .locator('main[data-variant] .su-dash')
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => {})
  return page.evaluate(scanSheetGrammar, {
    edit: state.edit,
    emptyLines: EMPTY_LINES
  })
}
