/**
 * NO RAW MARKUP (entity display language E4). The corpus-wide scan is
 * a post-render assertion in the build (`./site`, over every page it wrote); this suite covers the scan itself and one page's Mention, without
 * rendering the corpus a second time.
 */

import { describe, expect, it } from 'bun:test'
import { renderRoute } from '../../lib/__tests__/pages'
import { assertNoRawMarkup, findRawMarkup, renderedBody } from '../rawMarkup'

describe('the raw-markup scan', () => {
  it('finds [[ in a page body, with its context', () => {
    const html = '<html><head></head><body><p>Deals [[Burn (X)]] damage.</p></body></html>'
    expect(findRawMarkup(html)).toContain('[[Burn (X)]]')
  })

  it('ignores [[ in the head and in script blocks (island props are data)', () => {
    const html =
      '<html><head><title>[[x]]</title></head><body><p>Clean.</p>' +
      '<script type="application/json">{"text":"[[Burn]]"}</script></body></html>'
    expect(findRawMarkup(html)).toBeUndefined()
  })

  it('ignores script blocks whatever their case, closed with or without space', () => {
    const html =
      '<HTML><BODY><p>Clean.</p><SCRIPT type="application/json">{"t":"[[Burn]]"}</SCRIPT >' +
      '<Script>"[[Heat]]"</sCrIpT\n></BODY></HTML>'
    expect(renderedBody(html)).toBe('<BODY><p>Clean.</p></BODY></HTML>')
    expect(findRawMarkup(html)).toBeUndefined()
  })

  it('cuts until nothing changes, so the pieces around a cut cannot form a new block', () => {
    const html = '<body><scr<script>x</script>ipt>[[Burn]]</script><p>Clean.</p></body>'
    expect(renderedBody(html)).toBe('<body><p>Clean.</p></body>')
  })

  it('still scans after an unterminated <script, and past a tag that only starts like one', () => {
    expect(findRawMarkup('<body><script>[[Burn]]</body>')).toContain('[[Burn]]')
    expect(findRawMarkup('<body><scripts>[[Burn]]</scripts></body>')).toContain('[[Burn]]')
  })

  it('refuses the build when any page carried raw markup', () => {
    expect(() => assertNoRawMarkup([])).not.toThrow()
    expect(() => assertNoRawMarkup(['/a/: …[[Burn]]…'])).toThrow(/1 page\(s\) render raw/)
  })
})

describe('rendered pages', () => {
  it('draws a rules-text trait as a Mention linked to its page, with its Peek on a press (E27)', () => {
    const html = renderRoute('/roll-tables/mechapult')
    expect(renderedBody(html)).toMatch(
      /<a href="\/traits\/burn\/" class="su-inline-ref su-inline-ref--link su-focus-ring su-inline-ref--term" data-peek="traits:[^"]+" data-peek-press="">Burn \(X\)<\/a>/
    )
    expect(findRawMarkup(html)).toBeUndefined()
  })

  // One page per render path the sample above does not reach: the build scan
  // covers every page, these keep each path's markup under test.
  it.each([
    [
      'a hybrid class, its trees and their owners',
      '/classes/fabricator',
      // The Compact title's attributes are its classes' and the hand-back's to
      // change; the hybrid's own title is what this pins.
      'title="Hybrid"><span>Hybrid</span>'
    ],
    ['a two-roll columns table', '/roll-tables/callsign-table', 'data-island="ColumnsTableIsland"'],
    [
      'a server-rendered card with its trait chips',
      '/abilities/auto-turret',
      'data-chip-class="traits"'
    ]
  ])('renders %s without raw markup', (_label, route, marker) => {
    const html = renderRoute(route)
    expect(renderedBody(html)).toContain(marker)
    expect(findRawMarkup(html)).toBeUndefined()
  })
})
