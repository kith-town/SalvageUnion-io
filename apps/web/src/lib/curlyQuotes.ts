/** A single quote that opens a word, or closes one; the same mark is also an apostrophe. */
const OPENS = /(?<=^|[\s(])'(?=\S)/g
const CLOSES = /(?<=\S)'(?=$|[\s).,:])/g

/** A word that is short for another, whose first mark is an apostrophe ('Til, Rock 'n' Roll). */
const SHORTENED = /(?:^|[\s(])'(?:n|em|til|tis|twas|cause|round|bout)(?![a-z])/i

/**
 * A name as it is printed: the straight quotes round a nickname (Crawler #430
 * 'Tenacity', Cara "Blaze" Voss) drawn curly. Only one clear pair is turned:
 * where the marks could be apostrophes the name stays as typed, and only where
 * the name is drawn, since what the player typed is what is saved.
 */
export function curlyQuotes(name: string): string {
  const drawn = name.replace(/(^|[\s(])"([^"\s][^"]*)"(?=$|[\s).,:])/g, '$1“$2”')
  const [opens, ...moreOpens] = [...drawn.matchAll(OPENS)].map(match => match.index)
  const [closes, ...moreCloses] = [...drawn.matchAll(CLOSES)].map(match => match.index)
  if (opens === undefined || closes === undefined || closes <= opens + 1) return drawn
  if (moreOpens.length > 0 || moreCloses.length > 0 || SHORTENED.test(drawn)) return drawn
  return `${drawn.slice(0, opens)}‘${drawn.slice(opens + 1, closes)}’${drawn.slice(closes + 1)}`
}
