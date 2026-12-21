/**
 * Trait-reference markup in rules text: `[[TraitName]]` and
 * `[[[TraitName] (param)]]`.
 *
 * Pure string work — nothing here touches entities or the ORM.
 *
 * The package barrel (`lib/index.ts`) re-exports, by name, only what
 * consumers import.
 */

/**
 * Represents a parsed trait reference from text
 */

export type ParsedTraitReference = {
  /** The full matched text including brackets */
  fullMatch: string

  /** The trait name (e.g., "Hot", "Burn", "Explosive") */
  traitName: string

  /** The parameter if present (e.g., "3", "X", "2") */
  parameter?: string

  /** The start index of the match in the original text */
  startIndex: number

  /** The end index of the match in the original text */
  endIndex: number
}

/**
 * Parse trait references from text
 * Handles both simple [[TraitName]] and parameterized [[[TraitName] (param)]] formats
 * @param text - The text to parse for trait references
 * @returns Array of parsed trait references
 *
 * @example
 * const text = "This has the [[Shield]] Trait and [[[Hot] (3)]] Trait"
 * const refs = parseTraitReferences(text)
 * // => [
 * //   { fullMatch: "[[Shield]]", traitName: "Shield", startIndex: 13, endIndex: 23 },
 * //   { fullMatch: "[[[Hot] (3)]]", traitName: "Hot", parameter: "3", startIndex: 35, endIndex: 48 }
 * // ]
 */

export function parseTraitReferences(text: string): ParsedTraitReference[] {
  const references: ParsedTraitReference[] = []

  // The name/param classes exclude their own OPENING delimiter as well as the
  // closing one, so every scan is bounded at the next `[` / `(` instead of
  // running to end-of-string from each of many `[[` starts (quadratic).
  //
  // The word-shape requirement lives in `isTraitName` below, not the regex: as
  // a regex (`[A-Z][A-Za-z-]+(?:\s+[A-Z][A-Za-z-]+)*`) it nests a quantifier
  // inside a quantifier, which backtracks quadratically on input like
  // `[[[Aa Aa Aa Aa …`. The predicate is a linear scan.

  // Pattern for parameterized traits: [[[TraitName] (param)]]
  //
  // The separator is `\s*`, not `\s+`: nothing in the authoring pipeline
  // enforces the space, and both rendering consumers (the UI library's
  // parseTraitReferences, the bot's linkifyTraitRefs) have always accepted
  // `[[[Melee](2)]]`. Requiring it here made this parser the ONE reader that
  // yielded zero references for markup every renderer resolved — a silent
  // divergence waiting on the first space-less authoring. The name/param
  // character classes stay tight (`[^\][]` / `[^)(]`), which is what bounds
  // each scan.
  const paramPattern = /\[\[\[([^\][]+)\]\s*\(([^)(]+)\)\]\]/g

  // Pattern for simple traits: [[TraitName]]
  const simplePattern = /\[\[([^\][]+)\]\]/g

  // Find all parameterized trait references first
  let match = paramPattern.exec(text)
  while (match !== null) {
    const traitName = match[1]
    const parameter = match[2]
    if (traitName && parameter) {
      references.push({
        fullMatch: match[0],
        traitName,
        parameter,
        startIndex: match.index,
        endIndex: match.index + match[0].length
      })
    }
    match = paramPattern.exec(text)
  }

  // Find all simple trait references
  match = simplePattern.exec(text)
  while (match !== null) {
    const current = match

    // Skip if this position is already covered by a parameterized match
    const isAlreadyMatched = references.some(
      ref => current.index >= ref.startIndex && current.index < ref.endIndex
    )

    if (!isAlreadyMatched) {
      const traitName = current[1]
      if (traitName) {
        references.push({
          fullMatch: current[0],
          traitName,
          startIndex: current.index,
          endIndex: current.index + current[0].length
        })
      }
    }
    match = simplePattern.exec(text)
  }

  // Sort by start index
  references.sort((a, b) => a.startIndex - b.startIndex)

  return references
}

/**
 * Rewrite every trait reference in `text` through `render`, leaving the
 * surrounding prose untouched.
 *
 * This exists so a consumer that only wants to SUBSTITUTE (the Discord bot
 * turning each reference into a markdown link, say) composes the canonical
 * parser instead of re-implementing the bracket grammar with a regex of its
 * own — which is exactly how three subtly different `[[Trait]]` regexes came
 * to exist. Renderers that need positions (React, which must interleave nodes
 * rather than strings) still call {@link parseTraitReferences} directly; this
 * is the string-in/string-out shape on top of it, not a second grammar.
 *
 * @param text - Rules text possibly containing `[[Trait]]` / `[[[Trait] (p)]]`
 * @param render - Maps one parsed reference to its replacement text
 * @returns The text with every reference replaced
 *
 * @example
 * replaceTraitReferences(text, (ref) =>
 *   ref.parameter ? `${link(ref.traitName)} ${ref.parameter}` : link(ref.traitName)
 * )
 */

export function replaceTraitReferences(
  text: string,
  render: (reference: ParsedTraitReference) => string
): string {
  const references = parseTraitReferences(text)
  if (references.length === 0) return text

  const out: string[] = []
  let cursor = 0
  for (const reference of references) {
    // References are sorted and the parser drops a simple match that starts
    // inside a parameterized one, so this only ever skips a pathological
    // overlap — but splicing an overlapping range would duplicate or drop
    // prose, so the cursor is the authority rather than the assumption.
    if (reference.startIndex < cursor) continue
    out.push(text.slice(cursor, reference.startIndex), render(reference))
    cursor = reference.endIndex
  }
  out.push(text.slice(cursor))
  return out.join('')
}

/**
 * The text with each trait reference read as plain words — `[[Vulnerable]]` as
 * "Vulnerable", `[[[Hot] (3)]]` as "Hot (3)" — for a surface that prints
 * prose without rendering references (a clamped lead, the static fallback,
 * meta text).
 */
export function plainTraitText(text: string): string {
  return replaceTraitReferences(text, reference =>
    reference.parameter === undefined
      ? reference.traitName
      : `${reference.traitName} (${reference.parameter})`
  )
}
