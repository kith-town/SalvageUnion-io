/**
 * SU's search ranking: the kit's (`kithtown`, the one every kit site shares),
 * with what Salvage Union adds as data: the aliases its readers type and a
 * boost for the kinds that are the rules. Every matcher (the browser index,
 * the server's walk, the bot) ranks through here, so they never disagree.
 */
import type { SearchMatchFacts as KitSearchMatchFacts, SearchRanking } from 'kithtown'
import {
  scoreSearchMatch as kitScoreSearchMatch,
  searchAliases as kitSearchAliases,
  matchSearchTokens,
  searchAliasTable,
  searchNameWords
} from 'kithtown'

export {
  matchSearchTokens,
  type SearchQuery,
  searchNameWords,
  searchOneSlipAway,
  searchSquashedName,
  searchWordForm,
  searchWordStem,
  suggestSearchQuery,
  tokenizeSearchQuery
} from 'kithtown'

/**
 * What a reader types for a rule other than its name: a stat's abbreviation as
 * the sheets print it, a table by its famous result, and the phrases players
 * say at the table ("long range", "who goes first"). By the name of the
 * entity it finds; a whole query equal to one ranks just under an exact name,
 * so the page it names leads. Search's own list: never a field of the game data.
 */
const ALIASES_AS_PRINTED: Readonly<Record<string, readonly string[]>> = {
  'Ability Points': ['AP'],
  // The range bands, as they are said.
  Close: ['close range', 'range bands'],
  'Core Mechanic': [
    'nat 20',
    'natural 20',
    'nat 1',
    'natural 1',
    'd20',
    'dice',
    'how to roll',
    'how do I roll',
    'what do I roll'
  ],
  'Crawler Downtime': ['TP', 'Training Points', 'level up', 'how do I level up'],
  'Energy Points': ['EP'],
  Far: ['far range', 'range bands'],
  // What happens at the cap: the trait of the same name is about some weapons' hits.
  'Heat Check': ['overheat'],
  'Group Initiative': ['initiative', 'turn order', 'who goes first'],
  'Hit Points': ['HP'],
  Long: ['long range', 'range bands'],
  // How far a Mech goes on its turn, as the table asks it.
  'Map Movement': ['how far'],
  'Mech Damage': ['my mech hits 0 SP'],
  Medium: ['medium range', 'range bands'],
  Move: ['how far'],
  'Multi-attack': ['can I shoot twice'],
  'Pilot Damage': ['heal', 'healing', 'how to heal', 'how do I heal'],
  Range: ['range bands'],
  'Salvage Value': ['SV'],
  'Structure Points': ['SP'],
  'Tech Level': ['TL'],
  // A rule with no entry of its own: the site's index gives it a row (`searchIndexBuild`).
  'Training Points': ['TP', 'level up', 'levelling up', 'leveling up', 'how do I level up'],
  'Turn action': ['can I shoot twice']
}

/**
 * The kinds that ARE the rules: on a query that matched prose alone ("turn
 * order", "combat") they come ahead of the hundreds of entities whose text
 * happens to hold the words; on a name tier it only breaks a tie ("scrap":
 * the rule leads).
 */
export const RULES_KIND_BOOST: Readonly<Record<string, number>> = {
  guides: 4,
  keywords: 3,
  traits: 3,
  'roll-tables': 2
}

let ranking: SearchRanking | undefined

/** SU's ranking, built on first use: a page that only matches names never builds the aliases. */
function rankingOf(): SearchRanking {
  ranking ??= { aliases: searchAliasTable(ALIASES_AS_PRINTED), kindBoost: RULES_KIND_BOOST }
  return ranking
}

/** The aliases of the entity of this lowered name, or none. */
export function searchAliases(nameText: string): readonly string[] {
  return kitSearchAliases(nameText, rankingOf().aliases)
}

/** What a matcher knows about one hit: the kit's facts, the kind as SU's schema name. */
export type SearchMatchFacts = Omit<KitSearchMatchFacts, 'kind'> & {
  /** The entity's schema: the rules' own kinds rank ahead on equal terms. */
  schemaName?: string
}

/** The score from which the kit adds no kind boost: its name-prefix tier. */
const KIT_BOOST_UNDER = 50

/**
 * A hit's score on the kit's tiers, with SU's aliases and rules-kind boost.
 * The kit adds the boost only under its name-prefix tier; from there SU adds
 * a thousandth of it, a tie-break that never crosses a tier, so a rule leads
 * another kind's entry of the same name ("scrap": the keyword over the ability).
 */
export function scoreSearchMatch(facts: SearchMatchFacts): number {
  const { schemaName, ...rest } = facts
  const score = kitScoreSearchMatch(
    schemaName === undefined ? rest : { ...rest, kind: schemaName },
    rankingOf()
  )
  const boost = facts.embedded ? 0 : (RULES_KIND_BOOST[schemaName ?? ''] ?? 0)
  const placed = facts.usedTypo ? undefined : placeInName(facts.tokens, facts.nameText)
  const embedded = facts.embedded ? 1 : 0
  if (placed !== undefined && inNameTiers(score + embedded)) {
    return placed + boost / 1000 - embedded
  }
  return score >= KIT_BOOST_UNDER ? score + boost / 1000 : score
}

/** The kit's tiers for a query somewhere in a name: every token in it (20), inside it (25), a prefix (50). */
const inNameTiers = (score: number): boolean => score >= 20 && score < 80

/** Whole words of a name, however much of it: over a name that only starts with what is typed (50, and up to 10 for its fields). */
const WHOLE_WORDS_SCORE = 61
/** What the query's share of the name adds: "laser" is more of Red Laser than of Red Laser Pistol. */
const NAME_SHARE_WEIGHT = 18
/** A query found only inside a name's word ("saw" in Chainsaw): under every tier that names it. */
const INSIDE_WORD_SCORE = 19

/**
 * A name-tier hit's score by where the query stands in the name: as whole
 * words, the more of the name the higher; or nowhere at a word's start. A word
 * begun ("las" for Laser Boat) or in another form keeps the kit's tier.
 */
function placeInName(tokens: readonly string[], nameText: string): number | undefined {
  const words = searchNameWords(nameText)
  const typed = tokens.flatMap(token => searchNameWords(token))
  if (typed.length === 0 || words.length === 0) return undefined
  if (typed.every(token => words.includes(token))) {
    const length = (list: readonly string[]) => list.join(' ').length
    return WHOLE_WORDS_SCORE + NAME_SHARE_WEIGHT * Math.min(1, length(typed) / length(words))
  }
  const inside = (token: string) =>
    nameText.includes(token) && !words.some(word => word.startsWith(token))
  return typed.some(inside) ? INSIDE_WORD_SCORE : undefined
}

/**
 * A text as the kit's matcher reads one: its words, single-spaced, one space
 * in front ("carried" finds "Carry weight" only so). A matcher tests a token
 * against this and the raw text both.
 */
export function searchHaystack(text: string): string {
  return ` ${searchNameWords(text.toLowerCase()).join(' ')}`
}

/**
 * Does an entry's text hold this token? Where a word starts, so "jury" never
 * finds an injury: a token with marks of its own ("bio-titan", "+2") is read
 * in the raw text, as the haystack holds its parts apart. `haystack` is the
 * text's (`searchHaystack`).
 */
export function searchTextHolds(text: string, haystack: string, token: string): boolean {
  const word = token.trim()
  return /^[a-z0-9]+$/.test(word) ? haystack.includes(` ${word}`) : text.includes(token)
}

/**
 * `matchSearchTokens`, then the same with a word found inside the name's own
 * ("saw" in Chainsaw), which a matcher offers only when nothing names the
 * query (`inside`).
 */
export function matchSearchEntry(
  tokens: readonly string[],
  nameWords: readonly string[],
  nameText: string,
  holds: (token: string) => boolean
): { matches: boolean; usedTypo: boolean; inside: boolean } {
  const match = matchSearchTokens(tokens, nameWords, holds)
  if (match.matches) return { ...match, inside: false }
  const inside = matchSearchTokens(
    tokens,
    nameWords,
    token => holds(token) || nameText.includes(token)
  )
  return { ...inside, inside: inside.matches }
}

const SENTENCE_MARKS = '?!,;:'

/** A word without the sentence marks it ends on. A loop, not a pattern: a pattern backtracks on a long run of marks. */
export function withoutSentenceMarks(word: string): string {
  let end = word.length
  while (end > 0 && SENTENCE_MARKS.includes(word[end - 1] as string)) end--
  return word.slice(0, end)
}
