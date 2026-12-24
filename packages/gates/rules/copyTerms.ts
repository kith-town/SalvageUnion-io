/**
 * Copy lint for game terms — the `copy` rule set of `tools/check-rule-sets.ts`.
 *
 * The book capitalises its game nouns: the Core Book writes "Mech" 968 times and "mech" 15,
 * "Pilot" 452 and "pilot" 16. An audit of the app's copy found it lower case about half the time
 * ("mech" 91, "Mech" 77), "TL" where the book says "Tech N" or "Tech Level", "Heat Cap" in prose
 * where the book says "Heat Capacity", and the product named three ways. None of that fails
 * typecheck, lint or a test, so nothing held it.
 *
 * ## The corpus: what counts as copy
 *
 * Every `.ts`/`.tsx` file a user-facing surface ships (`COPY_DIRS`), parsed
 * with oxc, contributes:
 *
 *   - every JSX text node;
 *   - every string literal and template-literal chunk that reads as prose (two words separated
 *     by whitespace), outside an import, the calls whose arguments are not copy (`isSkippedCall`:
 *     a `bookQuote(…)`, the book's own words held to the book by the rules-fidelity lock; a
 *     `console.*` line; a zod `.describe(…)`) and the JSX attributes that carry markup rather
 *     than words (`NON_COPY_ATTRS`).
 *
 * A one-word string literal is an identifier far more often than copy (`schema === 'mech'`): not
 * read; a one-word JSX text node is. A catalogue message (ADR-054) is read without its `{name}`s.
 *
 * ## The rules
 *
 *   - `lowercase-term` — a game term written with a lower-case word. The term
 *     list is `data/keywords.json`, so the dataset is the style guide: a
 *     keyword counts when the dataset's own prose (book text, held verbatim by
 *     the fidelity lock) capitalises it in at least `CAPITALISED_SHARE` of at
 *     least `MIN_USES` uses. That keeps "Mech", "Pilot", "Tech Level" and
 *     "Hit Points", and leaves the keywords the book also uses as plain English
 *     ("move", "damaged", "group").
 *   - `banned-variant` — a spelling the book or the product does not use:
 *     `BANNED`, plus any other casing of the app's area names in
 *     `game-domain/src/product.ts` (read from that file, never retyped).
 *
 *   - `straight-apostrophe` — a typewriter apostrophe (') between letters in
 *     copy: "the world's best", "Don't". The app's copy is set with the
 *     typographic one (’), which 117 catalogue messages already used when 49
 *     did not; two styles on one page read as two hands. Read from every
 *     string of a catalogue module (with its `{name}`s, so `{name}'s` counts)
 *     and from every prose string and JSX text elsewhere; a template literal
 *     is read whole, so `${name}'s Game` counts too.
 *
 * A file whose lower-case terms are right as written is an `EXEMPTIONS` entry (`copyExemptions.ts`);
 * a word whose straight apostrophe is the book's or the dataset's own is an `APOSTROPHE_EXEMPTIONS` entry there.
 *
 * All allow none: no count is recorded anywhere, so any finding fails.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseSync } from 'oxc-parser'
import type { Finding, Rule, RuleSet } from '../lib/ruleEngine'
import { GENRE_AFTER, isCapitalised, termPattern, titleCase } from './copyCase'

export { termPattern }

import { listFiles } from '../lib/ruleEngine'
import { assertScanFloor } from '../lib/scanFloor'
import { assertCoversWorkspaces } from '../lib/workspaceCoverage'
import { apostropheFindings } from './copyApostrophe'
import { isApostropheExempt, notExempt } from './copyExemptions'
import * as glyphs from './copyGlyphs'
import type { Node } from './copyWalk'
import { attrName, isNode, isSkippedCall, lineIndex, NON_COPY_ATTRS, PROSE } from './copyWalk'
import { loneSignFindings } from './loneSign'
import { CATALOGUE_DIR as CATALOGUE } from './uiStrings'

// ── the corpus ───────────────────────────────────────────────────────────────

/** The source trees whose strings reach a reader. */
const COPY_DIRS = [
  'apps/web/src',
  'apps/discord-bot/src',
  'packages/game-domain/src',
  'packages/salvageunion-reference/lib'
] as const

/** Files in those trees that are not shipped copy; the shared database's strings are SQL. */
const SKIP_FILE =
  /(^|\/)(__tests__|_generated|generated)\/|\.(test|d)\.tsx?$|\/proseDeviations\.ts$|(^|\/)src\/worker\/shared\//

export type CopyString = { file: string; line: number; text: string }

/** Every copy string in one source file. Pure: the caller reads the file. */
export function extractCopy(file: string, source: string): CopyString[] {
  const lineOf = lineIndex(source)
  const out: CopyString[] = []
  const words = (s: string) => (file.startsWith(`${CATALOGUE}/`) ? s.replace(/\{\w+\}/g, '') : s)
  const push = (text: string, start: unknown) => {
    const trimmed = text.replace(/\s+/g, ' ').trim()
    if (trimmed) out.push({ file, line: lineOf(Number(start)), text: trimmed })
  }
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const x of v) visit(x)
      return
    }
    if (!isNode(v)) return
    switch (v.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ImportExpression':
      case 'TSImportType':
      case 'TSExternalModuleReference':
        return
      case 'ExportNamedDeclaration':
        visit(v.declaration)
        return
      case 'CallExpression':
        if (isSkippedCall(v.callee)) return
        break
      case 'JSXAttribute': {
        const name = attrName(v)
        if (name && (NON_COPY_ATTRS.has(name) || name.startsWith('data-'))) return
        break
      }
      case 'JSXText':
        if (typeof v.value === 'string' && /[A-Za-z]/.test(v.value)) push(v.value, v.start)
        return
      case 'Literal':
        if (typeof v.value === 'string' && PROSE.test(words(v.value))) push(words(v.value), v.start)
        return
      case 'TemplateElement': {
        const cooked = (v.value as { cooked?: unknown } | undefined)?.cooked
        if (typeof cooked === 'string' && PROSE.test(cooked)) push(cooked, v.start)
        return
      }
    }
    for (const [k, x] of Object.entries(v)) if (k !== 'parent') visit(x)
  }
  visit(parseSync(file, source).program)
  return out
}

function copyFiles(root: string): string[] {
  return listFiles(root, COPY_DIRS, ['.ts', '.tsx']).filter(f => !SKIP_FILE.test(f))
}

function collectCopy(root: string): CopyString[] {
  return copyFiles(root).flatMap(f => extractCopy(f, readFileSync(join(root, f), 'utf8')))
}

// ── the term list: data/keywords.json, weighed by the dataset's own prose ────

export const DATA_DIR = 'packages/salvageunion-reference/data'

/** A keyword is a capitalised term when the dataset capitalises at least this share of its uses… */
export const CAPITALISED_SHARE = 0.8
/** …across at least this many uses. */
export const MIN_USES = 5

/** Fields that name or key a record rather than say something about it. */
const NON_PROSE_KEYS = new Set(['id', 'name', 'source', 'slug', 'booklet'])

/** The keywords' plain names: "difficult terrain (False Flag)" is "difficult terrain". */
function keywordTerms(root: string): string[] {
  const raw = JSON.parse(readFileSync(join(root, DATA_DIR, 'keywords.json'), 'utf8')) as {
    name: string
  }[]
  const terms = raw
    .map(k => k.name.replace(/\s*\(.*\)\s*$/, '').trim())
    .filter(t => t && !t.includes('/'))
  return [...new Set(terms)]
}

function datasetProse(root: string): string {
  const prose: string[] = []
  const walk = (v: unknown, key: string): void => {
    if (typeof v === 'string') {
      if (!NON_PROSE_KEYS.has(key) && /\s/.test(v)) prose.push(v)
    } else if (Array.isArray(v)) {
      for (const x of v) walk(x, key)
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, k)
    }
  }
  for (const f of listFiles(root, [DATA_DIR], ['.json'])) {
    walk(JSON.parse(readFileSync(join(root, f), 'utf8')), '')
  }
  return prose.join('\n')
}

export type TermUse = { term: string; capitalised: number; lower: number }

/** Each keyword with how the dataset's prose spells it. */
export function weighTerms(root: string): TermUse[] {
  const text = datasetProse(root)
  return keywordTerms(root).map(term => {
    let capitalised = 0
    let lower = 0
    for (const m of text.matchAll(termPattern(term))) {
      if (isCapitalised(m[0])) capitalised++
      else lower++
    }
    return { term, capitalised, lower }
  })
}

/** The keywords the dataset capitalises: the `lowercase-term` list. */
export function capitalisedTerms(uses: readonly TermUse[]): string[] {
  return uses
    .filter(u => {
      const n = u.capitalised + u.lower
      return n >= MIN_USES && u.capitalised / n >= CAPITALISED_SHARE
    })
    .map(u => u.term)
}

// ── banned variants ──────────────────────────────────────────────────────────

export type Banned = {
  pattern: RegExp
  /** The spelling to use instead; a match spelled exactly so passes. */
  say: string
  why: string
  /** A string that is wholly this (a bare label) is allowed. */
  allowWhole?: RegExp
  /** The one file that owns these words (a state's atom): the spelling is allowed there. */
  allowIn?: string
}

/** The loading atom: the one place "Loading <thing>…" is spelled (chrome K6). */
export const LOADING_ATOM = 'apps/web/src/components/containers/loadingCopy.ts'

/** The searcher's copy: the one place "No results found" is spelled (chrome K8). */
export const SEARCH_COPY = 'apps/web/src/components/compositions/searchCopy.ts'

/** Spellings the book does not use, each with what it says instead and where. */
export const BANNED: readonly Banned[] = [
  {
    pattern: /(?<![\w-])TL ?\d?(?![\w-])/g,
    say: 'Tech Level, or Tech N',
    why: 'the book never abbreviates it: "Tech Level 1" (Core Book p.15), "TECH 1" to "TECH 6" (p.3)'
  },
  {
    pattern: /(?<![\w-])Heat Cap(?!acity)(?![\w-])/gi,
    say: 'Heat Capacity',
    why: 'the book writes "Heat Capacity" in prose (Core Book p.97, p.234), and every long label spells it out'
  },
  {
    // "scrapped" and "scrapping" are only ever the verb; "Scrap" is the verb
    // where it opens a sentence before its object ("Scrap the mech").
    pattern:
      /(?<![\w-])[Ss]crap(?:ped|ping)(?![\w-])|(?<=^|[.!?]\s)Scrap(?= (?:a|an|the|this|that|it|them)\b)/g,
    say: 'Break down (or Delete, for a record)',
    why: 'Scrap is the currency; the book\'s verb is "break down" (Core Book p.248), and the ruleset\'s verb list (§3.12) is Copy / Move / Delete / Break down'
  },
  {
    // Hard rule R16: one verb per act. A unit leaving a Game moves.
    pattern: /(?<![\w-])Remove from (?:the )?[Cc]ampaign(?![\w-])/g,
    say: 'Move to your Builder',
    why: 'moving a unit is one verb, Move (ruleset §3.12, hard rule R16); Remove reads as Delete'
  },
  {
    // The shared container is a Campaign on every site (Jrvs 2026-12-22); "the game" is Salvage Union.
    pattern: /(?<![\w-])Games?(?![\w-])(?! Licen[cs]e| text)/g,
    say: 'Campaign',
    why: 'the container a table plays in is a Campaign in everything a player reads (glossary §1)'
  },
  {
    // …and a unit joining one moves too.
    pattern: /(?<![\w-])Add from your Builder(?![\w-])/g,
    say: 'Move in from your Builder',
    why: 'moving a unit is one verb, Move (ruleset §3.12, hard rule R16)'
  },
  {
    // The site's own places go by plain names (Jrvs 2026-12-24), never the ones
    // they once had; a lower-case "hangar" is Play's, where spare mechs wait
    // ("In hangar"). The SRD's Training Bay is a crawler bay, in the dataset.
    pattern: /(?<![\w-])(?:Hangar|Training Bay)(?![\w-])/g,
    say: 'Builder',
    why: "the account's page is the Builder (glossary §2, §9, §16)"
  },
  {
    pattern: /(?<![\w-])Mediator['’]s Kit(?![\w-])/g,
    say: 'NPCs & Encounters',
    why: "a Mediator's own NPCs and encounters go by what they are (glossary §16)"
  },
  {
    pattern: /(?<![\w-])(?:Mech Workshop|Denizens of the Wasteland)(?![\w-])/g,
    say: 'Mechs, or NPCs & Creatures',
    why: 'a Reference section goes by a plain name, not the book’s chapter title (glossary §16)',
    // The book's titles, kept so search still finds a section by them.
    allowIn: 'apps/web/src/messages/lib.ts'
  },
  {
    // The tool is Reference, as the header's switch names it. The site's own
    // name ("Salvage Union SRD") and the acronym's definition ("(SRD)") stay.
    pattern: /(?<!Salvage Union\s)(?<![\w(-])SRD(?![\w)-])/g,
    say: 'Reference',
    why: 'the tool is "Reference" in the header switch; one name per area (hard rule R16)',
    // The drawer's brand stamp; the Homebrew switch, in the owner's words (ADR-061).
    allowWhole: /^(?:SRD|Share with the SRD)$/
  },
  {
    // C11: a linked unit is its relation chip, `MECH | Mazona`.
    pattern: /(?<![\w-])Assigned (?:Mech|Pilot)(?![\w-])/gi,
    say: 'the relation chip (`relation()`: `MECH | Mazona`), with no role stamp',
    why: 'a linked unit is one relation chip, label first, the same in Read and Edit (C11)'
  },
  {
    // An initialism is a name, not a shout.
    pattern: /(?<![\w-])(?!(?:TTRPG|JSON|JPEG|HTML|CORS)(?![\w-]))[A-Z]{4,}(?![\w-])/g,
    say: 'sentence case',
    why: 'caps in a sentence shout; a capitalised label is the stamp component (Badge shape="stamp"), ruleset §3.12',
    // A string with no lower case is a label set in caps on purpose (the
    // Discord bot's `-# FOUND IN` subtext, where a stamp cannot reach).
    allowWhole: /^[^a-z]*$/
  },
  // ── One loading voice (chrome K6) ──
  {
    // A loading line spelled at the call site: "Loading game data", the caps
    // "LOADING…" or a "Loading..." with three dots. `loadingCopy` assembles it.
    pattern: /(?<![\w-])Loading(?![\w-])/g,
    say: 'loadingCopy',
    why: 'one loading voice, "Loading <thing>…": render `Pending` / `Skeleton` / `RoutePending` with a `label`, or call `loadingCopy(label)` (chrome K6)',
    allowIn: LOADING_ATOM
  },
  {
    pattern: /(?<![\w-])(?:[Pp]lease wait|[Hh]ang tight|[Ff]etching|[Hh]ydrating)(?![\w-])/g,
    say: 'loadingCopy',
    why: 'a wait says "Loading <thing>…" (`loadingCopy`), never another verb (chrome K6)'
  },
  // ── One empty state, one error per job (chrome K8) ──
  {
    pattern: /(?<![\w-])(?:[Rr]etry|Reload (?:page|app))(?![\w-])/g,
    say: 'Try again',
    why: 'the one retry verb is "Try again" (chrome K8)'
  },
  {
    pattern: /(?<![\w-])[Ff]ailed to(?![\w-])/g,
    say: '<thing> could not be <done>. Try again.',
    why: 'a failed act says what did not happen and "Try again" (`toast.error`); a crash is `RecoveryPanel` (chrome K8)'
  },
  {
    pattern: /(?<![\w-])No results found(?![\w-])/g,
    say: 'NO_RESULTS',
    why: 'a search that matched nothing is the searcher\'s words (`NO_RESULTS`, `noResultsFor`); an empty collection is "No <things> yet." (`EmptyState`, chrome K8)',
    allowIn: SEARCH_COPY
  }
]

export const PRODUCT_FILE = 'packages/game-domain/src/product.ts'

/** The app's two area names, `build` and `play` of `PRODUCT`, read from its source. */
export function productNames(root: string): { build: string; play: string } {
  const source = readFileSync(join(root, PRODUCT_FILE), 'utf8')
  const build = source.match(/\bbuild: '([^']+)'/)?.[1]
  const play = source.match(/\bplay: '([^']+)'/)?.[1]
  if (!build || !play) throw new Error(`${PRODUCT_FILE}: cannot read PRODUCT.build/play`)
  return { build, play }
}

/**
 * Any other casing of the area names, and of a name without its leading
 * "The" ("Cantina"). A bracketed `[cantina]`, a log tag, is not the name. A
 * one-word name ("Games") is a common noun too, so its casing is not policed.
 */
export function productBans(product: { build: string; play: string }): Banned[] {
  const named = [product.build, product.play].filter(name => /\s/.test(name))
  const spellings = named.flatMap(name => {
    const bare = name.replace(/^The\s+/, '')
    return bare === name ? [name] : [name, bare]
  })
  return spellings.map(spelling => ({
    pattern: new RegExp(`(?<!\\[)${termPattern(spelling).source}(?!\\])`, 'gi'),
    say: spelling,
    why: `the product is spelled once, in ${PRODUCT_FILE} (import PRODUCT)`
  }))
}

// ── glyphs that stand in for an icon (chrome K11) ────────────

/**
 * Every arrow-as-back in copy (JSX text, a string or template chunk), every
 * text ⋯ drawn in JSX (its text, or a string handed to a JSX attribute or
 * child) and every forward arrow drawn as JSX text (its text, or a string
 * that is a JSX child: `{last ? 'End' : 'Advance ›'}`). A forward arrow in a
 * template or an attribute (`HP → 4` in a proposal's name) is a value's
 * change, not a way on. Pure: the caller reads the file.
 */
export function glyphFindings(file: string, source: string): Finding[] {
  const lineOf = lineIndex(source)
  const out: Finding[] = []
  const raw = (v: Node) => source.slice(Number(v.start), Number(v.end))
  const check = (v: Node, text: string, inJsx: boolean, drawn = false) => {
    if (glyphs.BACK_GLYPHS.test(text)) {
      out.push({
        file,
        line: lineOf(Number(v.start)),
        detail: `"${text.trim()}": back is ChevronLeft and the place's name (BackLabel), never an arrow character`
      })
    }
    if (glyphs.DECORATIVE_GLYPHS.test(text.replace(glyphs.MEANING_MARKS, ''))) {
      out.push({
        file,
        line: lineOf(Number(v.start)),
        detail: `"${text.trim()}": no sparkle, warning or info sign or emoji in copy; an icon is lucide's at its Size, a state shows only as the exception`
      })
    }
    if (inJsx && glyphs.ELLIPSIS_GLYPH.test(text)) {
      out.push({
        file,
        line: lineOf(Number(v.start)),
        detail: `"${text.trim()}": ⋯ is lucide's Ellipsis at its Size, never a text character`
      })
    }
    if (drawn && glyphs.SORT_GLYPHS.test(text)) {
      out.push({
        file,
        line: lineOf(Number(v.start)),
        detail: `"${text.trim()}": a sort mark is lucide's ChevronsUpDown (or ChevronUp/Down) at its Size, never ↕ as text`
      })
    }
    if (drawn && glyphs.FORWARD_GLYPHS.test(text)) {
      out.push({
        file,
        line: lineOf(Number(v.start)),
        detail: `"${text.trim()}": next is ChevronRight and the place's name (NextLabel), a value's change lucide's ArrowRight; never ›, → or &rsaquo; as text`
      })
    }
  }
  /** Whether a child keeps its parent's place as a JSX child (`a ? 'x' : 'y'`, `a && 'x'`). */
  const keepsPlace = (v: Node, key: string) =>
    (v.type === 'ConditionalExpression' && (key === 'consequent' || key === 'alternate')) ||
    (v.type === 'LogicalExpression' && key === 'right')
  // `drawn`: the node is a JSX child, drawn as text; `inAttr`: inside an attribute.
  const visit = (v: unknown, inJsx: boolean, drawn = false, inAttr = false): void => {
    if (Array.isArray(v)) {
      for (const x of v) visit(x, inJsx, drawn, inAttr)
      return
    }
    if (!isNode(v)) return
    switch (v.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        return
      case 'CallExpression':
        if (isSkippedCall(v.callee)) return
        break
      case 'JSXText':
        check(v, raw(v), true, true)
        return
      case 'Literal':
        if (typeof v.value === 'string') check(v, raw(v), inJsx, drawn)
        return
      case 'TemplateElement':
        check(v, raw(v), inJsx)
        return
      case 'JSXAttribute':
        for (const [k, x] of Object.entries(v)) if (k !== 'parent') visit(x, true, false, true)
        return
      case 'JSXExpressionContainer':
        for (const [k, x] of Object.entries(v)) {
          if (k !== 'parent') visit(x, true, !inAttr && k === 'expression', inAttr)
        }
        return
    }
    for (const [k, x] of Object.entries(v)) {
      if (k !== 'parent') visit(x, inJsx, drawn && keepsPlace(v, k), inAttr)
    }
  }
  visit(parseSync(file, source).program, false)
  return out
}

function collectGlyphs(root: string): Finding[] {
  return copyFiles(root).flatMap(f => {
    const source = readFileSync(join(root, f), 'utf8')
    return [...glyphFindings(f, source), ...loneSignFindings(f, source)]
  })
}

function collectApostrophes(root: string): Finding[] {
  return copyFiles(root)
    .flatMap(f => apostropheFindings(f, readFileSync(join(root, f), 'utf8')))
    .filter(f => !isApostropheExempt(f.file, f.word))
    .map(({ file, line, detail }) => ({ file, line, detail }))
}

// ── the rules ───────────────────────────────────────────────────────────────

const RULES: readonly Rule[] = [
  {
    id: 'lowercase-term',
    rule: 'a game term the dataset capitalises is written with a lower-case word',
    fix: 'capitalise it as the book does (Mech, Pilot, Tech Level, Hit Points)',
    mode: 'zero'
  },
  {
    id: 'banned-variant',
    rule: 'a spelling the book or the product does not use',
    fix: 'use the spelling the finding names',
    mode: 'zero'
  },
  {
    id: 'glyph',
    rule: "chrome K11 — back is ChevronLeft and the place's name, never ←, ‹ or &larr;; next is ChevronRight and the place's name, never ›, → or &rsaquo; drawn as JSX text; ⋯ is lucide's Ellipsis, never a text ⋯; and R12's one stepper — no Button whose whole text is − or +",
    fix: 'draw back as `<BackLabel to="Builder" />` and next as `<NextLabel to="Stats" />` inside the link or button (`Button back` for a way back); a value\'s change (6 → 4) is lucide\'s `ArrowRight` at the line\'s Size; draw ⋯ as `<Ellipsis size={iconSize…} />` (a menu: HeaderMenu `variant="overflow"`); step a count with `<Stat mode="edit" onChange={…} />`, a vital with `<VitalGauge steppers onChange={…} />`',
    mode: 'zero'
  },
  {
    id: 'straight-apostrophe',
    rule: "copy sets one apostrophe, the typographic ’: no straight ' between letters (the world's, Don't, {name}'s)",
    fix: 'type ’ (U+2019) where the finding shows \': "the world’s best", "Don’t"; a test or a preview that repeats the string takes the same character. A word that must equal the book\'s or the dataset\'s own spelling is an APOSTROPHE_EXEMPTIONS entry',
    mode: 'zero'
  }
]

/** Findings for a corpus, given the term list and the bans. Pure. */
export function lintCopy(
  copy: readonly CopyString[],
  terms: readonly string[],
  bans: readonly Banned[]
): Record<string, Finding[]> {
  const lowercase: Finding[] = []
  const banned: Finding[] = []
  // Longest first, so "weapons system" is one finding, not also "system".
  const termRes = [...terms]
    .sort((a, b) => b.length - a.length)
    .map(t => [t, termPattern(t)] as const)
  for (const c of copy) {
    const taken: [number, number][] = []
    for (const [term, re] of termRes) {
      for (const m of c.text.matchAll(re)) {
        const from = m.index
        const to = from + m[0].length
        if (taken.some(([a, b]) => from < b && to > a)) continue
        taken.push([from, to])
        if (isCapitalised(m[0])) continue
        if (term.toLowerCase() === 'mech' && GENRE_AFTER.test(c.text.slice(to))) continue
        lowercase.push({ file: c.file, line: c.line, detail: `"${m[0]}": say ${titleCase(term)}` })
      }
    }
    for (const ban of bans) {
      if (ban.allowWhole?.test(c.text) || ban.allowIn === c.file) continue
      for (const m of c.text.matchAll(ban.pattern)) {
        if (m[0] === ban.say) continue
        banned.push({ file: c.file, line: c.line, detail: `"${m[0]}": say ${ban.say}; ${ban.why}` })
      }
    }
  }
  return { 'lowercase-term': lowercase, 'banned-variant': banned }
}

/** Fewer files than this means a scanned directory moved (packages/gates/lib/scanFloor.ts). */
const FILE_FLOOR = 500
/** Fewer capitalised terms than this means keywords.json or the dataset moved. */
const TERM_FLOOR = 20

export const copyTerms: RuleSet = {
  id: 'copy',
  label: 'copy: game terms',
  rules: RULES,
  preflight(root) {
    assertScanFloor('copy', copyFiles(root).length, FILE_FLOOR)
    assertScanFloor(
      `copy (capitalised terms from ${DATA_DIR}/keywords.json)`,
      capitalisedTerms(weighTerms(root)).length,
      TERM_FLOOR
    )
    assertCoversWorkspaces('copy', COPY_DIRS, {
      'packages/gates': 'the gates themselves; their fixtures spell the variants they catch.'
    })
  },
  scan(root) {
    const terms = capitalisedTerms(weighTerms(root))
    const bans = [...BANNED, ...productBans(productNames(root))]
    const found = lintCopy(collectCopy(root), terms, bans)
    const lowercase = notExempt(found['lowercase-term'] ?? [])
    return {
      ...found,
      'lowercase-term': lowercase,
      glyph: collectGlyphs(root),
      'straight-apostrophe': collectApostrophes(root)
    }
  },
  exemptionsLive: 'packages/gates/rules/copyExemptions.ts',
  summary(root) {
    const terms = capitalisedTerms(weighTerms(root))
    return `${collectCopy(root).length} copy strings in ${copyFiles(root).length} files, ${terms.length} terms from keywords.json`
  }
}
