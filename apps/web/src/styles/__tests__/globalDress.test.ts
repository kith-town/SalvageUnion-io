/**
 * The page's global dress: what the browser paints itself (selected text, a
 * native control's fill, a phone's text inflation, a paragraph's last line)
 * is the site's, and a Reference page prints as blocks.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readPackageStylesheet } from './packageStylesheet'

const read = (file: string) => readFileSync(join(import.meta.dir, '..', file), 'utf8')

/** The declarations of the first rule whose selector list is exactly `selector`. */
function ruleOf(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no rule for ${selector}`)
  return css.slice(at, css.indexOf('}', at))
}

describe('the global dress', () => {
  const css = readPackageStylesheet()

  test('selected text is ink on the caution yellow, never the browser blue', () => {
    const rule = ruleOf(css, '::selection')
    expect(rule).toContain('background-color: var(--color-caution);')
    expect(rule).toContain('color: var(--color-tone-ink);')
  })

  test('the window’s scrollbar is an ink thumb on the desk, set once', () => {
    expect(css.match(/scrollbar-color:[^;]*;/g)).toEqual([
      'scrollbar-color: var(--color-ink-60) var(--color-desk);'
    ])
  })

  test('headings and prose never end on a word alone', () => {
    const rule = ruleOf(css, 'h1,\nh2,\nh3,\nh4,\nh5,\nh6,\np,\nli,\ndd,\nblockquote,\nfigcaption')
    expect(rule).toContain('text-wrap: pretty;')
  })

  test('a native control fills in ink, and a turned phone keeps the type size', () => {
    const reset = read('reset.css')
    const root = ruleOf(reset, 'html,\n:host')
    expect(root).toContain('color-scheme: light;')
    expect(root).toContain('accent-color: var(--color-ink);')
    expect(root).toContain('-webkit-text-size-adjust: 100%;')
    expect(root).toContain('\n  text-size-adjust: 100%;')
  })

  test('a label that is a button keeps the case of its line', () => {
    expect(ruleOf(css, '.su-chip-link')).toContain('text-transform: inherit;')
  })
})

describe('a Reference page on paper', () => {
  test('the page is the kit’s shell, and its content a flex column on a screen only', () => {
    const pages = read('pages.css')
    const screen = pages.slice(pages.indexOf('@media screen {\n  st-page > main {'))
    const block = screen.slice(0, screen.indexOf('\n}\n'))
    expect(block).toContain('st-page > main {\n    display: flex;')
    expect(read('entry.css')).toContain("@import 'kithtown/ui/page.css' layer(su-kit);")
    // An inline `display` would beat the print sheet, so the layout holds none.
    const layout = readFileSync(
      join(import.meta.dir, '../../reference/layouts/BaseLayout.tsx'),
      'utf8'
    )
    const page = layout.slice(layout.indexOf('const PAGE = {'), layout.indexOf('export type'))
    expect(page).not.toContain('display:')
    expect(page).not.toContain('flexDirection')
  })
})
