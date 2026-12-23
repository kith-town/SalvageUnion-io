import { describe, expect, test } from 'bun:test'
import { META_END, META_START } from '../../lib/documentHead'
import { THEME_SCRIPT } from '../../lib/themeScript'
import { renderShell } from '../shell'

describe('renderShell', () => {
  const html = renderShell()

  test('wraps its link-preview block in the markers the Worker swaps between', () => {
    expect(html.indexOf(META_START)).toBeLessThan(html.indexOf(META_END))
    expect(html.slice(html.indexOf(META_START), html.indexOf(META_END))).toContain('og:image')
  })

  test('is a document whose scripts are the look’s and the source entry, with no canonical', () => {
    expect(html).toStartWith('<!doctype html>')
    expect(html.match(/<script/g)).toHaveLength(2)
    expect(html).toContain(`<script>${THEME_SCRIPT}</script>`)
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>')
    expect(html).toContain('<div id="root" data-main=""></div>')
    expect(html).not.toContain('rel="canonical"')
  })
})
