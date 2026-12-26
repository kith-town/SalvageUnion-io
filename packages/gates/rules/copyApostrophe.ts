/** The copy set's `straight-apostrophe` rule (`copyTerms.ts` says what it holds). */

import type { Finding } from '../lib/ruleEngine'
import { lineIndex, PROSE, walkCopy } from './copyWalk'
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
  walkCopy(file, source, {
    jsxText: check,
    literal: (text, start) => {
      if (inCatalogue || PROSE.test(text)) check(text, start)
    },
    template: (chunks, start) => {
      const texts = chunks.map(chunk => chunk.text)
      if (inCatalogue || PROSE.test(texts.join(' '))) check(texts.join('{}'), start)
    }
  })
  return out
}
