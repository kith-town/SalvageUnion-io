/**
 * A rules term asked about inside a phrase ("overheat" in "what happens when
 * my mech overheats", r7 E1): the half of search ranking that reads the whole
 * corpus's results, not one hit's. Both matchers call it the same way: when
 * no result names the whole query, each guide, keyword or trait whose name
 * the query holds is added or lifted to its term score.
 */

import type { SearchQuery } from './searchRanking'
import {
  RULES_KIND_BOOST,
  searchAliases,
  searchNameWords,
  searchWordForm,
  withoutSentenceMarks
} from './searchRanking'

/** Whether `words` holds `run` as consecutive words. */
function holdsRun(words: readonly string[], run: readonly string[]): boolean {
  if (run.length === 0 || run.length > words.length) return false
  for (let i = 0; i + run.length <= words.length; i++) {
    if (run.every((word, j) => words[i + j] === word)) return true
  }
  return false
}

/** Words a clause ends at: "heal | in the crawler", "how | can my crawler be healed". */
const ENDS_A_CLAUSE: ReadonlySet<string> = new Set(
  'in on at with after before if when while to from near inside aboard for and or how what during by using but then so'
    .split(' ')
    .map(searchWordForm)
)

/** The words each saying of `verb` ("heal", "level up") is about: its clause, before it and after. */
function clausesOf(asked: readonly string[], verb: string): readonly string[][] {
  const run = verb.split(' ').map(searchWordForm)
  const ends = (word: string) => ENDS_A_CLAUSE.has(word)
  return asked.flatMap((_, at) => {
    if (!run.every((word, i) => asked[at + i] === word)) return []
    const before = asked.slice(0, at)
    const after = asked.slice(at + run.length)
    const end = after.findIndex(ends)
    return [
      [
        ...before.slice(before.map(ends).lastIndexOf(true) + 1),
        ...after.slice(0, end < 0 ? undefined : end)
      ]
    ]
  })
}

/**
 * The rules a question asks about in words that stand apart: "heal my damaged
 * mech", "how do mechs heal". A Mech's can as well be the Pilot's ("how do I
 * heal if my mech explodes"), whose rule its own aliases find, so both lead;
 * a `sameClause` rule wants its thing beside the verb ("upgrade my mech at our
 * crawler" upgrades no crawler).
 */
const ASKED_APART: ReadonlyMap<
  string,
  { thing: string; done: readonly string[]; sameClause: boolean }
> = new Map(
  Object.entries({
    'Mech Damage': {
      thing: 'mech',
      done: ['heal', 'repair', 'fix', 'fixing'],
      sameClause: false
    },
    'Upgrading your Union Crawler': {
      thing: 'crawler',
      done: ['upgrade', 'level up'],
      sameClause: true
    }
  }).map(([name, asked]) => [name.toLowerCase(), asked])
)

const NOT_A_MECH: ReadonlySet<string> = new Set(['crawler', 'drone'].map(searchWordForm))

/** Whether the question asks about this rule in words that stand apart. */
function asksApart(asked: readonly string[], nameText: string): boolean {
  const rule = ASKED_APART.get(nameText)
  if (rule === undefined) return false
  const thing = searchWordForm(rule.thing)
  return rule.done.some(verb =>
    clausesOf(asked, verb).some(
      clause =>
        clause.includes(thing) ||
        // Said of a crawler or a drone, a Mech elsewhere in the question is not what is mended.
        (!rule.sameClause && asked.includes(thing) && !clause.some(word => NOT_A_MECH.has(word)))
    )
  )
}

/**
 * The lowest literal name tier (`scoreSearchMatch`): a result at or over
 * it names the query.
 */
export const SEARCH_NAMES_IT = 20

/** A slip of the whole name ("jurry rig" for Jury Rig) names the query too: the kit's tier for one. */
const SLIP_NAMES_IT = 15

/** Whether a result names the whole query, as typed or one slip away: no term inside it leads then. */
export const searchNamesQuery = (score: number, usedTypo: boolean): boolean =>
  score >= (usedTypo ? SLIP_NAMES_IT : SEARCH_NAMES_IT)

/** The kinds a term asked about inside a phrase is: the rules' own words. */
const TERM_KINDS: ReadonlySet<string> = new Set(['guides', 'keywords', 'traits'])

/** What a question says when it is a roll table it asks about: "how do I roll for morale". */
const ASKS_FOR_A_TABLE: ReadonlySet<string> = new Set(['roll', 'table'].map(searchWordForm))

/**
 * The Pilot's words when they stand alone, and what else they can be said of:
 * "heal my crawler" and "level up my mech" are not the Pilot's rules.
 */
const SAID_OF_OTHERS: readonly { verb: string; things: readonly string[] }[] = [
  { verb: 'heal', things: ['crawler', 'drone'] },
  { verb: 'level up', things: ['mech', 'crawler', 'drone'] }
].map(({ verb, things }) => ({ verb, things: things.map(searchWordForm) }))

/** The Pilot, as a question says them: "can my drone heal me". */
const THE_PILOT: ReadonlySet<string> = new Set(['pilot', 'me', 'myself', 'us'].map(searchWordForm))

/** Whether the alias's verb is said of something other than a Pilot, every time it is said. */
function saidOfOthers(asked: readonly string[], alias: readonly string[]): boolean {
  const said = SAID_OF_OTHERS.find(({ verb }) => clausesOf(alias, verb).length > 0)
  if (said === undefined) return false
  return clausesOf(asked, said.verb).every(
    clause =>
      clause.some(word => said.things.includes(word)) && !clause.some(word => THE_PILOT.has(word))
  )
}

/** The one roll table that is a rule: how a roll is made at all. */
const THE_DICE = 'Core Mechanic'.toLowerCase()

/** A word of a question as an alias has it: no quotes, brackets or full stop round it, no possessive. */
function bareWord(word: string): string {
  const [bare = ''] = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/u.exec(word) ?? []
  return bare.replace(/['’]s$/, '')
}

/**
 * A term asked about inside a phrase ("overheat" in "what happens when my
 * mech overheats"): over every hit in the prose, under the name tiers that
 * name the whole query.
 */
const TERM_IN_QUERY_SCORE = 70

/** How much a term found in every entry loses: a common word ("mech") ranks under a rare one. */
const TERM_SHARE_WEIGHT = 10

/**
 * Whether the query holds this rules term (a guide's, keyword's or trait's
 * name, or one of its aliases) among its words, in any form of them:
 * "overheat" in "overheat mech", Map Movement in "how far can my mech move".
 * A matcher asks it only when no result names the whole query
 * ({@link SEARCH_NAMES_IT}), and ranks each term found with
 * {@link searchTermScore}: the rules term leads the prose that holds the
 * other words. With `named`, a result does name the query ("repair my mech":
 * the Repair ability), and only a rule asked about in words apart joins it.
 */
export function searchNamesTerm(
  query: SearchQuery,
  nameText: string,
  schemaName?: string,
  named = false
): boolean {
  const table = schemaName === 'roll-tables'
  if (!TERM_KINDS.has(schemaName ?? '') && !table) return false
  if (named && !ASKED_APART.has(nameText)) return false
  const said = (query.rawQuery ?? query.loweredQuery).split(/\s+/).map(withoutSentenceMarks)
  const forms = (words: readonly string[]) => words.map(searchWordForm)
  const asked = forms(said.map(bareWord))
  if (asksApart(asked, nameText)) return true
  if (named) return false
  if (table && nameText !== THE_DICE && !asked.some(word => ASKS_FOR_A_TABLE.has(word)))
    return false
  const name = forms(searchNameWords(nameText))
  if (holdsRun(forms(query.tokens.map(withoutSentenceMarks)), name) || holdsRun(forms(said), name))
    return true
  return searchAliases(nameText).some(alias => {
    const words = forms(alias.split(/\s+/))
    return holdsRun(asked, words) && !saidOfOthers(asked, words)
  })
}

/**
 * A term's score ({@link searchNamesTerm}), by its kind and by `share`, the
 * part of the corpus (0 to 1) whose text holds its name: of two terms in one
 * question, the rarer is what is asked about ("overheat" before "mech"). How
 * a roll is made ranks under the roll asked about ("how do I roll initiative").
 */
export function searchTermScore(schemaName: string, share: number, nameText?: string): number {
  if (nameText === THE_DICE) return TERM_IN_QUERY_SCORE - 1
  return TERM_IN_QUERY_SCORE + (RULES_KIND_BOOST[schemaName] ?? 0) - share * TERM_SHARE_WEIGHT
}
