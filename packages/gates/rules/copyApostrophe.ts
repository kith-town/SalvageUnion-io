/** The copy set's `straight-apostrophe` rule (`copyTerms.ts` says what it holds). */

import { parseSync } from 'oxc-parser'
import type { Finding } from '../lib/ruleEngine'
import { attrName, isNode, isSkippedCall, lineIndex, NON_COPY_ATTRS, PROSE } from './copyWalk'
import { CATALOGUE_DIR as CATALOGUE } from './uiStrings'

/** A straight apostrophe between letters, or after a `{name}` or a template's `${…}`: the word it sits in. */
const STRAIGHT_APOSTROPHE = /(?:[\p{L}\p{N}]+|\{\w*\})'\p{L}+/gu

export type ApostropheFinding = Finding & { word: string }

/**
 * Every word in copy spelled with a straight apostrophe. A catalogue module's
 * strings are all read, placeholders kept; elsewhere a string is read when it
 * is prose (`PROSE`), as `extractCopy` reads it. A template literal is read as
 * one string, each `${…}` standing as `{}`. Pure: the caller reads the file.
 */
export function apostropheFindings(file: string, source: string): ApostropheFinding[] {
  const lineOf = lineIndex(source)
  const out: ApostropheFinding[] = []
  const inCatalogue = file.startsWith(`${CATALOGUE}/`)
  const check = (text: string, start: unknown) => {
    for (const m of text.matchAll(STRAIGHT_APOSTROPHE)) {
      const word = m[0].replace(/^\{\w*\}/, '')
      out.push({
        file,
        line: lineOf(Number(start)),
        word,
        detail: `"${word}": write ${word.replaceAll("'", '’')}, with the typographic apostrophe (’, U+2019)`
      })
    }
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
        if (typeof v.value === 'string') check(v.value, v.start)
        return
      case 'Literal':
        if (typeof v.value === 'string' && (inCatalogue || PROSE.test(v.value))) {
          check(v.value, v.start)
        }
        return
      case 'TemplateLiteral': {
        const quasis = Array.isArray(v.quasis) ? v.quasis : []
        const text = quasis
          .map(q => (isNode(q) ? (q.value as { cooked?: unknown } | undefined)?.cooked : ''))
          .join('{}')
        if (inCatalogue || PROSE.test(text.replace(/\{\}/g, ' '))) check(text, v.start)
        visit(v.expressions)
        return
      }
    }
    for (const [k, x] of Object.entries(v)) if (k !== 'parent') visit(x)
  }
  visit(parseSync(file, source).program)
  return out
}
