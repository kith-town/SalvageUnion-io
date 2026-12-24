/**
 * The sheet-grammar scan (`_sheetGrammar.ts`, hard rule R11) on hand-written
 * markup in `LiveSheet`'s class names: the shell, the strip and
 * the dashboard, Read's typeset body and Edit's one remove control. The browser run
 * (`design-walk.e2e.ts`) walks every sheet kind; this holds what each rule
 * finds without one.
 */
import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { EMPTY_LINES, findSheetGrammar, scanSheetGrammar } from '../_sheetGrammar'

afterAll(() => {
  // The document is shared with every later file in the run: leave it empty.
  document.body.innerHTML = ''
})

beforeEach(() => {
  document.body.innerHTML = ''
})

const EDIT = '<button>Edit</button>'
const SHARE = '<button aria-label="Share this sheet">Share</button>'

const STRIP = '<div class="su-sheet-stats"><div class="su-mast"></div></div>'
const DASH = '<div class="su-dash"></div>'

/** A Live Sheet of `kind`: its band's corner, then its body. */
const sheet = ({
  corner = `${EDIT}${SHARE}`,
  body = DASH,
  strip = STRIP,
  kind = 'pilot'
}: {
  corner?: string | null
  body?: string | null
  strip?: string
  kind?: string
}) => {
  const band = `<div class="su-chapter-band">${
    corner === null ? '' : `<div class="su-chapter-band__corner">${corner}</div>`
  }</div>`
  const live = body === null ? '' : `<div class="su-sheet-live-body">${body}</div>`
  return `<main data-variant="${kind}">${band}${strip}${live}</main>`
}

const scan = (html: string, edit = false) => {
  document.body.innerHTML = html
  return scanSheetGrammar({ edit, emptyLines: EMPTY_LINES })
}
const details = (html: string, edit = false) => scan(html, edit).map(f => `${f.rule}: ${f.detail}`)

describe('shell', () => {
  test('a Live Sheet with its corner, Edit, strip and dashboard is within the law', () => {
    expect(scan(sheet({}))).toEqual([])
    expect(scan(sheet({}), true)).toEqual([])
  })

  test('in one column the acts stand beside the band and the counters are the strip', () => {
    const html = `<main data-variant="pilot"><div class="su-sheet-head"><div class="su-chapter-band"></div><div class="su-rail-acts">${EDIT}</div></div><div class="su-counters"></div><div class="su-sheet-live-body">${DASH}</div></main>`
    expect(scan(html)).toEqual([])
  })

  test('a page that is no Live Sheet is one finding', () => {
    expect(details('<main><h1>Pilot</h1></main>')).toEqual([
      'shell: no LiveSheet (`main[data-variant]`)'
    ])
  })

  test('a band with no corner, and a sheet with no body, are findings', () => {
    expect(details(sheet({ corner: null, body: null, kind: 'mech' }))).toEqual([
      'shell: mech: the band has no corner',
      'shell: mech: no sheet body'
    ])
  })

  test('a writable sheet offers Edit', () => {
    expect(details(sheet({ corner: SHARE }))).toEqual([
      'shell: pilot: a writable sheet with no Edit'
    ])
    // A sheet the viewer may only read has no Share, so no Edit is owed.
    expect(scan(sheet({ corner: '' }))).toEqual([])
  })

  test("Share and Delete are the corner's, never the body's", () => {
    const body = `${DASH}<button>Delete pilot</button><button aria-label="Share">⤴</button><button>Shared notes</button>`
    expect(details(sheet({ body }))).toEqual([
      'shell: pilot: "Delete pilot" in the body',
      'shell: pilot: "Share" in the body'
    ])
  })
})

describe('the strip and the dashboard', () => {
  test('every kind has both', () => {
    const none = ['hero: npc: no dashboard beside its strip']
    expect(details(sheet({ body: '<p>Bonesaw</p>', kind: 'npc' }))).toEqual(none)
    expect(details(sheet({ strip: '', kind: 'npc' }))).toEqual(none)
  })

  test('the side half holds nothing the unit carries; the page may', () => {
    const held = '<div data-storage-side="mech"></div>'
    expect(scan(sheet({ body: `<div class="su-dash">${held}</div>`, kind: 'mech' }))).toEqual([])
    const strip = `<div class="su-sheet-stats"><div class="su-mast"></div>${held}</div>`
    expect(details(sheet({ strip, kind: 'mech' }))).toEqual([
      'aside: mech: carried things on the side half (mech)'
    ])
  })
})

describe('Read and Edit', () => {
  test('Read is typeset: no field, slider, stepper or empty section', () => {
    const body = [
      DASH,
      '<input aria-label="Callsign" />',
      '<input type="hidden" name="id" />',
      '<textarea name="notes"></textarea>',
      '<div role="slider" aria-label="Hit Points"></div>',
      '<button aria-label="Increase Hit Points">+</button>',
      `<p>${EMPTY_LINES[0]}</p>`
    ].join('')
    expect(details(sheet({ body }))).toEqual([
      'read: pilot: a field in Read (Callsign)',
      'read: pilot: a field in Read (notes)',
      'read: pilot: a field in Read (Hit Points)',
      'read: pilot: a stepper in Read (Increase Hit Points)',
      `read: pilot: an empty section in Read ("${EMPTY_LINES[0]}")`
    ])
  })

  test('Edit may hold fields, and its every remove control is SheetRemoveButton', () => {
    const body = [
      DASH,
      '<input aria-label="Callsign" />',
      '<button aria-label="Remove Ration Pack" class="su-sheet-item__remove"></button>',
      '<button aria-label="Remove Grappling Hook"></button>',
      '<button aria-label="Remove photo"></button>',
      '<button aria-label="Add gear"></button>'
    ].join('')
    expect(details(sheet({ body }), true)).toEqual([
      'remove: pilot: "Remove Grappling Hook" is not the one remove control'
    ])
  })
})

describe('findSheetGrammar', () => {
  /** A browser page over this document; `opening` is whether the sheet's opening ever shows. */
  const browser = (opening: boolean) => {
    const waited: string[] = []
    const page = {
      locator: (selector: string) => ({
        first: () => ({
          waitFor: async () => {
            waited.push(selector)
            if (!opening) throw new Error('Timeout 30000ms exceeded')
          }
        })
      }),
      evaluate: async <A, R>(read: (arg: A) => R, arg: A) => read(arg)
    }
    return { page: page as never, waited }
  }

  test('waits for the sheet’s opening, then scans in the state it is told', async () => {
    document.body.innerHTML = sheet({ corner: SHARE })
    const { page, waited } = browser(true)
    expect(await findSheetGrammar(page, { edit: false })).toEqual([
      { rule: 'shell', detail: 'pilot: a writable sheet with no Edit' }
    ])
    expect(waited).toEqual(['main[data-variant] .su-dash'])
  })

  test('a sheet whose opening never shows is still scanned, and says what is missing', async () => {
    document.body.innerHTML = '<main><h1>Pilot</h1></main>'
    const { page } = browser(false)
    expect(await findSheetGrammar(page, { edit: true })).toEqual([
      { rule: 'shell', detail: 'no LiveSheet (`main[data-variant]`)' }
    ])
  })
})
