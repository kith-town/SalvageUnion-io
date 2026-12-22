import type { Page } from '@playwright/test'
import type { Finding } from './_findings'

/**
 * Hard rule R11, one Live Sheet grammar (ruleset §0, §1.2): the scan a sheet's
 * view is held to, Read or Edit, whichever kind it is (`design-walk.e2e.ts`).
 *
 * - `shell` — the page is `LiveSheet`'s (`main[data-variant]`), its chapter
 *   band's corner holds the sheet's actions, and on a sheet the viewer may
 *   write the band offers Edit (Done while it writes).
 * - `hero` — a pilot, mech or crawler is its dashboard (`.su-dash`) in Read
 *   and Edit alike, its masthead and columns standing for the hero and the
 *   sidebar; an NPC opens on `SheetHero` (`.su-sheet-hero`), its vitals the
 *   one stack (`.su-sheet-vitals`): in the opening, or from the 64rem rung
 *   heading the sidebar (`.su-sheet-aside-vitals`). A phone in Read with
 *   plain vitals (`.su-phone-vitals`, ruleset §2.1) has tabs under them
 *   (`phone-tabs`).
 * - `vitals` — every gauge in the opening but a Mini's own is a `SheetVitalGauge`
 *   (`[data-vital]`), captioned in full words from the one map
 *   (`SHEET_VITAL_WORDS`, kept equal to `sheetVitals.model.ts` by
 *   `sheetVitals.test.ts`).
 * - `read` — Read is typeset: no field, slider or stepper in the body but
 *   session state's (a vital's, `[data-vital]`), and no empty section's
 *   "nothing here" line.
 * - `remove` — in Edit every remove control in the body is the one
 *   `SheetRemoveButton` (a photo's own control aside).
 * - `aside` — on a dashboard every carried list and hold is in its side
 *   column (its last `.su-dash__col`), or on a phone over both, never in the
 *   main one. Otherwise what the unit
 *   carries is the permanent right sidebar
 *   (`SheetColumns`, ruleset §1.2): a sheet that carries something has one
 *   (`[data-sheet-aside]`), every carried list (`[data-sheet-carried]`) and
 *   hold (`[data-storage-side]`) is in it, none of its sections folds (an
 *   entity's own sections, a bay's Bay Info, fold as R46 says), and it is
 *   under the opening: from the 64rem rung a column beside the main column
 *   (its top the opening's, its left past the main column's right), else
 *   stacked straight under the opening and over the main column. A sheet that
 *   carries nothing (an NPC) has none. A phone in Read has none either: what
 *   the unit carries is a tab.
 */

/** Each vital's full words, by its `data-vital` key (`SHEET_VITALS`' labels). */
export const SHEET_VITAL_WORDS: Record<string, string> = {
  hp: 'Hit Points',
  ap: 'Ability Points',
  sp: 'Structure Points',
  ep: 'Energy Points',
  heat: 'Heat Capacity'
}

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
  /** The seeded unit carries something (every kind but the NPC): its sheet has a sidebar. */
  carries: boolean
  words: Record<string, string>
  emptyLines: readonly string[]
}

/**
 * The scan itself, run in the page (`page.evaluate` sends its source, so it
 * reads nothing from this module's scope: everything comes in its one argument).
 */
export function scanSheetGrammar({
  edit,
  carries,
  words,
  emptyLines
}: SheetGrammarArgs): SheetGrammarFinding[] {
  const found: { rule: string; detail: string }[] = []
  const main = document.querySelector<HTMLElement>('main[data-variant]')
  if (!main) return [{ rule: 'shell', detail: 'no LiveSheet (`main[data-variant]`)' }]
  const kind = main.dataset.variant ?? '?'
  const band = main.querySelector('.su-chapter-band')
  const corner = band?.querySelector('.su-chapter-band__corner')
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

  const hero = body.querySelector('.su-sheet-hero')
  // A phone in Read: the plain vitals, then the tabs.
  const plain = edit ? null : body.querySelector('.su-phone-vitals')
  // A dashboard, in Read and Edit (R11): its masthead and columns stand for
  // the hero and the sidebar.
  const dash = body.querySelector('.su-dash')
  if (!hero && !plain && !dash) {
    found.push({ rule: 'hero', detail: `${kind}: the body opens on no SheetHero` })
  }
  if (plain && !body.querySelector('[role="tablist"], st-tab-list')) {
    found.push({ rule: 'phone-tabs', detail: `${kind}: no tabs under the vitals` })
  }
  // From the 64rem rung a sheet with a sidebar draws its vitals at its head.
  const asideVitals = body.querySelector<HTMLElement>('.su-sheet-aside-vitals')
  const vitalsHome = [hero, asideVitals].filter((el): el is Element => el !== null)
  const vitals = vitalsHome.some(el => el.querySelector('.su-sheet-vitals'))
  if (hero && !vitals) found.push({ rule: 'hero', detail: `${kind}: no vitals stack` })
  const inVitals = (selector: string) =>
    vitalsHome.flatMap(el => [...el.querySelectorAll<HTMLElement>(selector)])
  for (const pip of inVitals('[data-pip]')) {
    // A Mini's own gauge (a crew lead's HP cells, R46) is the entity's, not a sheet vital.
    if (!pip.closest('[data-vital]') && !pip.closest('.su-entity-mini')) {
      found.push({ rule: 'vitals', detail: `${kind}: a gauge that is no SheetVitalGauge` })
      break
    }
  }
  for (const v of inVitals('[data-vital]')) {
    const key = v.dataset.vital ?? ''
    const full = words[key]
    const text = (v.textContent ?? '').replace(/\s+/g, ' ')
    if (!full) found.push({ rule: 'vitals', detail: `${kind}: a vital "${key}" off the map` })
    else if (!text.toLowerCase().includes(full.toLowerCase())) {
      found.push({ rule: 'vitals', detail: `${kind}: ${key} not captioned "${full}"` })
    }
  }

  // The sidebar: what the unit carries, beside the sheet or under its opening.
  const aside = body.querySelector<HTMLElement>('[data-sheet-aside]')
  if (carries && !aside && !plain && !dash)
    found.push({ rule: 'aside', detail: `${kind}: no sidebar` })
  if (!carries && aside) {
    found.push({ rule: 'aside', detail: `${kind}: a sidebar on a sheet that carries nothing` })
  }
  // On a dashboard the main column never holds what the unit carries.
  const misplaced = (held: Element) =>
    dash
      ? held.closest('.su-dash > .su-dash__col:not(:last-child)') !== null
      : held.closest('[data-sheet-aside]') === null
  for (const held of body.querySelectorAll('[data-sheet-carried], [data-storage-side]')) {
    if (misplaced(held)) {
      const name = held.getAttribute('aria-label') ?? held.getAttribute('data-storage-side')
      found.push({ rule: 'aside', detail: `${kind}: carried things outside the sidebar (${name})` })
    }
  }
  if (aside) {
    // An entity's own sections (a bay's Bay Info and When Damaged, R46) are its
    // to fold; the sidebar's sections are not.
    const folds = [...aside.querySelectorAll('.su-slab-section__head--fold')]
    if (folds.some(head => !head.closest('.su-entity-mini'))) {
      found.push({ rule: 'aside', detail: `${kind}: a section in the sidebar folds` })
    }
    const opening = body.querySelector('.su-sheet-columns__hero')?.getBoundingClientRect()
    const main = body.querySelector('.su-sheet-columns__main')
    const mainBox = main && main.childElementCount > 0 ? main.getBoundingClientRect() : null
    const side = aside.getBoundingClientRect()
    if (side.width === 0 || side.height === 0) {
      found.push({ rule: 'aside', detail: `${kind}: the sidebar is collapsed` })
    } else if (!opening) {
      found.push({ rule: 'aside', detail: `${kind}: no opening over the sidebar` })
    } else if (window.matchMedia('(width >= 64rem)').matches && mainBox) {
      // Page width: a column beside the opening and the main column, from the
      // opening's top, its vitals at its head.
      if (Math.abs(side.top - opening.top) > 1 || side.left < mainBox.right - 1) {
        found.push({ rule: 'aside', detail: `${kind}: the sidebar is not beside the sheet` })
      }
    } else if (side.top < opening.bottom - 1) {
      found.push({ rule: 'aside', detail: `${kind}: the sidebar is not under the opening` })
    } else if (
      Math.abs(side.left - opening.left) > 1 ||
      (mainBox && mainBox.top < side.bottom - 1)
    ) {
      // A phone: stacked straight under the opening, over the main column.
      found.push({ rule: 'aside', detail: `${kind}: the sidebar is not stacked under the opening` })
    }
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

export async function findSheetGrammar(
  page: Page,
  state: { edit: boolean; carries: boolean }
): Promise<Finding[]> {
  // The sheet loads its record after the route settles: wait for its opening.
  await page
    .locator('main[data-variant] :is(.su-sheet-hero, .su-dash)')
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => {})
  return page.evaluate(scanSheetGrammar, {
    edit: state.edit,
    carries: state.carries,
    words: SHEET_VITAL_WORDS,
    emptyLines: EMPTY_LINES
  })
}
