/** What a builder's step holds, in words: each pick's name, copies counted ("Rigging Arm, Mini Mortar ×2"). */
export function pickNames(names: readonly (string | undefined)[]): string | undefined {
  const counts = new Map<string, number>()
  for (const name of names) if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  if (counts.size === 0) return undefined
  return [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(', ')
}

/** As much of a note as a line or two of the side half holds. */
const NOTE_MAX = 60

/** What a step holds in the player's own words, cut short: a note is read on its step. */
export function pickWords(words: readonly string[]): string | undefined {
  const said = words
    .map(each => each.trim())
    .filter(Boolean)
    .join(', ')
  if (said.length <= NOTE_MAX) return said || undefined
  return `${said.slice(0, NOTE_MAX).trimEnd()}…`
}
