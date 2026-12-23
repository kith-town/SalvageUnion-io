import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * §1.8 signed in: the home's Welcome back doors take the place of its two
 * actions, never stand under them. The page is one HTML for every reader, so
 * this is the stylesheet's (`home-front.css`) under `html[data-srd-signed-in]`.
 */
const css = readFileSync(join(import.meta.dir, '..', 'home-front.css'), 'utf8')

/** The declarations of the rule whose selector is exactly the given text. */
function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`)
  expect(at).not.toBe(-1)
  return css.slice(at, css.indexOf('}', at))
}

test('signed in, the home swaps its two actions for the reader’s own doors (§1.8)', () => {
  expect(rule('html[data-srd-signed-in] .su-home-yours')).toContain('display: flex')
  expect(rule('html[data-srd-signed-in] .su-home .su-halves__side > .su-home-acts')).toContain(
    'display: none'
  )
})
