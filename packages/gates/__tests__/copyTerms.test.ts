import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { EXEMPTIONS } from '../rules/copyExemptions'
import {
  BANNED,
  CAPITALISED_SHARE,
  capitalisedTerms,
  copyTerms,
  DATA_DIR,
  extractCopy,
  LOADING_ATOM,
  lintCopy,
  MIN_USES,
  PRODUCT_FILE,
  productBans,
  productNames,
  SEARCH_COPY,
  termPattern,
  weighTerms
} from '../rules/copyTerms'

/**
 * `tools/check-rule-sets.ts` (the `copy` check) refuses lower-case game terms and banned spellings in
 * shipped copy. These pin what the extractor reads as copy, how the term list
 * is weighed from the dataset, and what each rule flags, against fixtures.
 */

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'copy-'))
  roots.push(root)
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), contents)
  }
  return root
}

const texts = (file: string, source: string) => extractCopy(file, source).map(c => c.text)

describe('extractCopy', () => {
  test('reads a catalogue message without its placeholders', () => {
    const src = "export const c = messages({ a: 'No Push at Heat {heat}', b: 'TL {level}' })"
    expect(texts('apps/web/src/messages/play.ts', src)).toEqual(['No Push at Heat'])
  })

  test('reads JSX text, copy attributes and prose string literals', () => {
    const src = [
      "import x from 'some mech module'",
      'export const A = () => (',
      '  <p aria-label="Assign a mech" className="su mech card">',
      '    Your mech',
      '  </p>',
      ')',
      "const note = 'A pilot flies one mech'",
      "const key = 'mech'",
      `const tpl = \`Build a \${x} mech now\``
    ].join('\n')
    expect(texts('a.tsx', src)).toEqual([
      'Assign a mech',
      'Your mech',
      'A pilot flies one mech',
      'Build a',
      'mech now'
    ])
  })

  test('skips book quotes, console lines and schema descriptions', () => {
    const src = [
      "const q = bookQuote({ source: 'Salvage Union Workshop Manual', page: 3 }, 'the mech moves')",
      "console.error('[app] a mech failed')",
      "const s = z.string().describe('Mech module names')",
      "const keep = 'a real pilot sentence'"
    ].join('\n')
    expect(texts('a.ts', src)).toEqual(['a real pilot sentence'])
  })

  test('reports the line each string starts on', () => {
    const [c] = extractCopy('a.ts', "\n\nconst a = 'two words'")
    expect(c?.line).toBe(3)
  })
})

describe('termPattern', () => {
  test('matches a word and its plural, any casing, and never a slug, path or host', () => {
    const re = termPattern('mech')
    const hits = (s: string) => [...s.matchAll(re)].map(m => m[0])
    expect(hits("Mechs and a mech's MECH")).toEqual(['Mechs', 'mech', 'MECH'])
    expect(hits('su-mech-card /schema/mech/ mech.salvageunion.io')).toEqual([])
  })
})

describe('the term list', () => {
  const data = (keywords: string[], prose: string) =>
    fixture({
      [`${DATA_DIR}/keywords.json`]: JSON.stringify(keywords.map(name => ({ name }))),
      [`${DATA_DIR}/systems.json`]: JSON.stringify([{ name: 'mech mech', description: prose }])
    })

  test('keeps a keyword the dataset capitalises, drops one it writes as plain English', () => {
    const prose = `${'The Mech and a Pilot can move. '.repeat(MIN_USES)} a pilot`
    const root = data(['mech', 'pilot', 'move', 'difficult terrain (False Flag)'], prose)
    const uses = weighTerms(root)
    expect(uses.find(u => u.term === 'mech')).toEqual({
      term: 'mech',
      capitalised: MIN_USES,
      lower: 0
    })
    expect(uses.map(u => u.term)).toContain('difficult terrain')
    expect(capitalisedTerms(uses)).toEqual(['mech', 'pilot'])
  })

  test('needs both the share and the sample size', () => {
    const n = MIN_USES * 10
    const lower = Math.ceil(n * (1 - CAPITALISED_SHARE)) + 1
    expect(
      capitalisedTerms([
        { term: 'often', capitalised: n - lower, lower },
        { term: 'rare', capitalised: MIN_USES - 1, lower: 0 },
        { term: 'kept', capitalised: MIN_USES, lower: 0 }
      ])
    ).toEqual(['kept'])
  })
})

describe('lintCopy', () => {
  const at = (text: string) => [{ file: 'a.tsx', line: 1, text }]

  test('flags a term with any lower-case word, once per span, longest term first', () => {
    const r = lintCopy(
      at('A Mech, a mech, Hit points, MECHS and weapons system'),
      ['mech', 'hit points', 'system', 'weapons system'],
      []
    )
    expect(r['lowercase-term']?.map(f => f.detail)).toEqual([
      '"weapons system": say Weapons System',
      '"Hit points": say Hit Points',
      '"mech": say Mech'
    ])
  })

  test('leaves the genre\'s name alone, and only that: "mech TTRPG", "mech tabletop RPG"', () => {
    const r = lintCopy(
      at('the best post-apocalyptic mech TTRPG, a mech tabletop RPG; scrap the mech'),
      ['mech'],
      []
    )
    expect(r['lowercase-term']?.map(f => f.detail)).toEqual(['"mech": say Mech'])
  })

  test('bans TL in prose and Heat Cap anywhere, a bare label included', () => {
    const r = lintCopy(
      [...at('Not enough TL 3 scrap'), ...at('exceeds its Heat Cap'), ...at('Heat Cap')],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"TL 3"',
      '"Heat Cap"',
      '"Heat Cap"'
    ])
    expect(lintCopy(at('Tech 3 and Heat Capacity'), [], BANNED)['banned-variant']).toEqual([])
  })

  test('one loading voice: a loading line is spelled only in the loading atom', () => {
    const r = lintCopy(
      [
        ...at('Loading game data'),
        ...at('Please wait while we fetch it'),
        ...at('Fetching your Campaigns')
      ],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"Loading"',
      '"Please wait"',
      '"Fetching"'
    ])
    const atom = [{ file: LOADING_ATOM, line: 1, text: 'Loading the crew now' }]
    expect(lintCopy(atom, [], BANNED)['banned-variant']).toEqual([])
    expect(lintCopy(at('the page is loading slowly'), [], BANNED)['banned-variant']).toEqual([])
  })

  test('one error per job: "Try again", no "Failed to", "No results found" only in the searcher', () => {
    const r = lintCopy(
      [
        ...at('Retry loading game data'),
        ...at('Failed to save pilot. Please retry.'),
        ...at('Reload page now'),
        ...at('No results found for this')
      ],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"Retry"',
      '"retry"',
      '"Failed to"',
      '"Reload page"',
      '"No results found"'
    ])
    const searcher = [{ file: SEARCH_COPY, line: 1, text: 'No results found for this' }]
    expect(lintCopy(searcher, [], BANNED)['banned-variant']).toEqual([])
    expect(
      lintCopy(at('That could not be saved. Try again.'), [], BANNED)['banned-variant']
    ).toEqual([])
  })

  test('bans Scrap as a verb, never the currency', () => {
    const r = lintCopy(
      [
        ...at('Mech scrapped'),
        ...at('Scrapping…'),
        ...at('Scrap the mech into the pool.'),
        ...at('Pay 5 Scrap this Downtime. Gain 3 Scrap into the pool.'),
        ...at('the Tech Level of the Scrap it would find')
      ],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"scrapped"',
      '"Scrapping"',
      '"Scrap"'
    ])
  })

  test('bans a unit move worded other than Move, SRD for the Reference and the retired place names (R16)', () => {
    const r = lintCopy(
      [
        ...at('Remove from Campaign'),
        ...at('+ Add from your Builder'),
        ...at('Search the SRD'),
        ...at('View in SRD'),
        ...at('Move to your Builder'),
        ...at('Move in from your Builder'),
        ...at('Back to Hangar'),
        ...at('Back to Training Bay'),
        ...at('From your Mediator’s Kit'),
        ...at('Open the Mech Workshop'),
        ...at('In hangar'),
        ...at('Salvage Union SRD and Character Manager'),
        ...at('This is a System Reference Document (SRD) for the game.'),
        ...at('SRD')
      ],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"Remove from Campaign"',
      '"Add from your Builder"',
      '"SRD"',
      '"SRD"',
      '"Hangar"',
      '"Training Bay"',
      '"Mediator’s Kit"',
      '"Mech Workshop"'
    ])
  })

  test('bans a shouted word in a sentence, but not an initialism or an all-caps label', () => {
    const r = lintCopy(
      [
        ...at('OVERLOAD. Reactor Overload 20'),
        ...at('the mech is DESTROYED'),
        ...at('JSON over CORS, for the Salvage Union TTRPG, in the app'),
        ...at('-# NOTHING FOUND IN'),
        ...at('Tech 3, HP 4')
      ],
      [],
      BANNED
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual([
      '"OVERLOAD"',
      '"DESTROYED"'
    ])
  })

  test('bans every other casing of the area names and a bare name, but not a log tag', () => {
    const bans = productBans({ build: 'Good Bay', play: 'The Hall' })
    const r = lintCopy(
      at('Open good bay or HALL, not Good Bay, The Hall, Hall or [hall]'),
      [],
      bans
    )
    expect(r['banned-variant']?.map(f => f.detail.split(':')[0])).toEqual(['"good bay"', '"HALL"'])
  })
})

describe('the rule set', () => {
  test('a one-word area name is a common noun too: its casing is not policed', () => {
    expect(productBans({ build: 'Good Bay', play: 'Campaigns' }).map(b => b.say)).toEqual([
      'Good Bay'
    ])
    expect(productBans({ build: 'Builder', play: 'Campaigns' })).toEqual([])
  })

  test('reads the area names from game-domain, not a copy of them', () => {
    const root = fixture({
      [PRODUCT_FILE]: "export const PRODUCT = { build: 'Some Bay', play: 'The Hall' } as const"
    })
    expect(productNames(root)).toEqual({ build: 'Some Bay', play: 'The Hall' })
    expect(() => productNames(fixture({ [PRODUCT_FILE]: 'export {}' }))).toThrow(PRODUCT_FILE)
  })

  test('scans a fixture tree end to end', () => {
    const root = fixture({
      [`${DATA_DIR}/keywords.json`]: JSON.stringify([{ name: 'mech' }]),
      [`${DATA_DIR}/chassis.json`]: JSON.stringify([{ text: 'The Mech '.repeat(MIN_USES) }]),
      [PRODUCT_FILE]: "export const PRODUCT = { build: 'Builder', play: 'The Cantina' }",
      'apps/web/src/routes/A.tsx': 'export const A = () => <p>Build a mech in cantina</p>',
      'apps/web/src/routes/__tests__/A.test.tsx': 'export const B = () => <p>a mech</p>'
    })
    const r = copyTerms.scan(root)
    expect(r['lowercase-term']?.map(f => f.file)).toEqual(['apps/web/src/routes/A.tsx'])
    expect(r['banned-variant']).toHaveLength(1)
    expect(copyTerms.summary?.(root)).toBe(
      // product.ts is shipped copy too
      '2 copy strings in 2 files, 1 terms from keywords.json'
    )
  })

  test('an exempt file keeps its lower-case terms; every exemption names a real file and says why', () => {
    const [first] = EXEMPTIONS
    if (!first) throw new Error('no exemption to test')
    const root = fixture({
      [`${DATA_DIR}/keywords.json`]: JSON.stringify([{ name: 'mech' }]),
      [`${DATA_DIR}/chassis.json`]: JSON.stringify([{ text: 'The Mech '.repeat(MIN_USES) }]),
      [PRODUCT_FILE]: "export const PRODUCT = { build: 'Builder', play: 'The Cantina' }",
      [first.file]: "export const quoted = 'a merc mech pilot'",
      'apps/web/src/routes/A.tsx': 'export const A = () => <p>Build a mech</p>'
    })
    expect(copyTerms.scan(root)['lowercase-term']?.map(f => f.file)).toEqual([
      'apps/web/src/routes/A.tsx'
    ])
    for (const e of EXEMPTIONS) {
      expect(existsSync(join(import.meta.dir, '../../..', e.file))).toBe(true)
      expect(e.rules).toEqual(['lowercase-term'])
      expect(e.reason.length).toBeGreaterThan(40)
    }
  })
})
