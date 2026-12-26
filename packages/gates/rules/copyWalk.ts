/** How the copy rules walk a source file's syntax tree (`copyTerms.ts`, `copyApostrophe.ts`). */

import { parseSync } from 'oxc-parser'

/**
 * JSX attributes whose value is markup, not words: a class list, an SVG path,
 * a media query. Every other attribute (`aria-label`, `title`, a component's
 * `label`) is copy.
 */
const NON_COPY_ATTRS = new Set([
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

function attrName(n: Node): string | undefined {
  return isNode(n.name) && typeof n.name.name === 'string' ? n.name.name : undefined
}

/** The copy a source file's syntax tree holds, as `walkCopy` hands it over; `start` is its offset. */
export type CopyReader = {
  /** The text between two JSX tags. */
  jsxText: (text: string, start: unknown) => void
  /** A string literal. */
  literal: (text: string, start: unknown) => void
  /** A template literal's chunks, in order, the expressions between them left out. */
  template: (chunks: readonly { text: string; start: unknown }[], start: unknown) => void
}

/**
 * Hand `read` every string in a source file that could be copy: none in an
 * import, in a call whose arguments are not copy (`isSkippedCall`) or in a
 * markup attribute (`NON_COPY_ATTRS`, `data-*`). What counts as prose is the
 * reader's to say.
 */
export function walkCopy(file: string, source: string, read: CopyReader): void {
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
        if (typeof v.value === 'string') read.jsxText(v.value, v.start)
        return
      case 'Literal':
        if (typeof v.value === 'string') read.literal(v.value, v.start)
        return
      case 'TemplateLiteral': {
        const quasis = Array.isArray(v.quasis) ? v.quasis.filter(isNode) : []
        const chunks = quasis.map(q => ({
          text: String((q.value as { cooked?: unknown } | undefined)?.cooked ?? ''),
          start: q.start
        }))
        read.template(chunks, v.start)
        visit(v.expressions)
        return
      }
    }
    for (const [k, x] of Object.entries(v)) if (k !== 'parent') visit(x)
  }
  visit(parseSync(file, source).program)
}
