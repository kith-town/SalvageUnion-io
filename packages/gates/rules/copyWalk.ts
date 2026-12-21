/** How the copy rules walk a source file's syntax tree (`copyTerms.ts`, `copyApostrophe.ts`). */

/**
 * JSX attributes whose value is markup, not words: a class list, an SVG path,
 * a media query. Every other attribute (`aria-label`, `title`, a component's
 * `label`) is copy.
 */
export const NON_COPY_ATTRS = new Set([
  'className',
  'class',
  'style',
  'd',
  'viewBox',
  'points',
  'transform',
  'sizes',
  'srcSet',
  'media',
  'accept',
  'autoComplete'
])

/** Two words separated by whitespace: the shortest string literal read as copy. */
export const PROSE = /[A-Za-z]{2,}[.,:;!?’']?\s+\S*[A-Za-z]/

export type Node = { type?: unknown; start?: unknown; [k: string]: unknown }
export const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && !Array.isArray(v)

export function lineIndex(source: string): (offset: number) => number {
  const starts = [0]
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1)
  return offset => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if ((starts[mid] ?? 0) <= offset) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
}

/**
 * Calls whose string arguments are not copy: `bookQuote(…)` holds the book's
 * own words, `console.*(…)` writes to a developer, and a zod `.describe(…)`
 * documents a schema field.
 */
export function isSkippedCall(callee: unknown): boolean {
  if (!isNode(callee)) return false
  if (callee.type === 'Identifier') return callee.name === 'bookQuote'
  if (callee.type !== 'MemberExpression' || !isNode(callee.property)) return false
  if (callee.property.name === 'describe') return true
  return isNode(callee.object) && callee.object.name === 'console'
}

export function attrName(n: Node): string | undefined {
  return isNode(n.name) && typeof n.name.name === 'string' ? n.name.name : undefined
}
