import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * A control answers a press, and a hover never sticks to a finger.
 *
 * A touch screen has no pointer to move away: a tap leaves `:hover` on what it
 * touched until the next tap lands elsewhere, so an ungated hover paint stays
 * on a button after it was pressed. Every hover paint therefore sits behind
 * `@media (hover: hover)`, and what a finger gets instead is `:active`, the
 * paint held while the press is down.
 */
const STYLES = join(import.meta.dir, '..')

function stylesheets(dir: string = STYLES): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : stylesheets(path)
    return path.endsWith('.css') ? [path] : []
  })
}

type Rule = { selector: string; media: string[] }

/** Every style rule of a stylesheet, with the at-rules it sits in. */
function rulesOf(source: string): Rule[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules: Rule[] = []
  const open: string[] = []
  let from = 0
  for (let i = 0; i < css.length; i++) {
    const char = css[i]
    if (char === ';') from = i + 1
    else if (char === '{') {
      const prelude = css.slice(from, i).trim().replace(/\s+/g, ' ')
      if (!prelude.startsWith('@')) {
        rules.push({ selector: prelude, media: open.filter(p => p.startsWith('@media')) })
      }
      open.push(prelude)
      from = i + 1
    } else if (char === '}') {
      open.pop()
      from = i + 1
    }
  }
  return rules
}

/** A selector list's parts, split at its top-level commas. */
const parts = (selector: string) => selector.split(/,(?![^(]*\))/).map(part => part.trim())

/**
 * A hover of the element's own: `:hover` outside any `:is(…)` or `:has(…)`
 * that offers another way in (`:is(:hover, :focus-within)`, a paused show).
 */
const ownHover = (part: string) =>
  part.replace(/:(?:is|has|where)\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '').includes(':hover')

const all = stylesheets().map(path => ({
  file: relative(STYLES, path),
  rules: rulesOf(readFileSync(path, 'utf8'))
}))
const everyRule = all.flatMap(({ rules }) => rules)
const has = (selector: string) => everyRule.some(rule => parts(rule.selector).includes(selector))

describe('hover and pressed', () => {
  test('the guard actually parsed the stylesheets', () => {
    expect(everyRule.length).toBeGreaterThan(1000)
    expect(everyRule.filter(rule => rule.selector.includes(':hover')).length).toBeGreaterThan(40)
  })

  test('every hover paint is behind `@media (hover: hover)`', () => {
    // A list that also names a state without `:hover` (a pressed option and
    // its hover) is that state's own rule: it holds a paint, it adds none.
    const ungated = all.flatMap(({ file, rules }) =>
      rules
        .filter(rule => parts(rule.selector).every(ownHover))
        .filter(rule => !rule.media.some(media => media.includes('hover: hover')))
        .map(rule => `${file}: ${rule.selector}`)
    )
    expect(
      ungated,
      'wrap the rule in `@media (hover: hover)`: a tap leaves an ungated hover on a touch screen'
    ).toEqual([])
  })

  test('every Button variant that answers the pointer answers a press', () => {
    const variants = everyRule
      .flatMap(rule => parts(rule.selector))
      .map(
        part => part.match(/^(\.su-btn--[a-z]+(?:\.su-btn--[a-z]+)?):hover:not\(:disabled\)$/)?.[1]
      )
      .filter((variant): variant is string => variant !== undefined)
    expect(variants.length).toBeGreaterThanOrEqual(6)
    expect(variants.filter(variant => !has(`${variant}:active:not(:disabled)`))).toEqual([])
  })

  test('the other pressed controls answer a press: tab, option, step, picker, choice', () => {
    const controls = [
      '.su-tab',
      '.su-seg__option',
      "[data-ground='ink'] .su-seg > .su-seg__option",
      '.su-step-btn',
      "[data-ground='ink'] .su-step-btn",
      '.su-field__picker',
      '.su-choice',
      '.su-open__toggle',
      '.su-union-bar__tab',
      '.su-inline-ref--link'
    ]
    expect(controls.filter(control => !has(`${control}:active`))).toEqual([])
  })

  test('a Segmented’s frame clips its options, so each draws its ring inside itself', () => {
    const css = readFileSync(join(STYLES, 'partials/controls.css'), 'utf8')
    expect(css).toMatch(/\.su-seg__option \{\s*--focus-ring-shadow: inset/)
    expect(everyRule.some(rule => /^\.su-seg:has\(.*focus-visible/.test(rule.selector))).toBe(false)
  })
})
