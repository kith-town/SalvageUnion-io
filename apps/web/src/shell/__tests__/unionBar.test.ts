import { describe, expect, test } from 'bun:test'
import { unionHere } from '../../lib/barLinks'
import { markUnionRoute } from '../../worker/shellMeta'
import { renderShell } from '../shell'
import { renderUnionBar } from '../unionBar'
import { SLOT_HOLD_ATTRIBUTE, slotSelector, UNION_SLOTS } from '../unionSlots'

/** The bar's markup in a document of its own. */
function bar(): Document {
  return new DOMParser().parseFromString(`<body>${renderUnionBar()}</body>`, 'text/html')
}

describe('the shell’s Union bar', () => {
  test('opens with the skip link, then the bar', () => {
    const body = bar().body
    // React hoists the mark's image preload ahead of it.
    const [skip, header] = Array.from(body.children).filter(el => el.tagName !== 'LINK')
    expect(skip?.getAttribute('href')).toBe('#main-content')
    expect(header?.tagName).toBe('HEADER')
    expect(header?.getAttribute('style')).toContain('view-transition-name:nav')
  })

  test('links its lockup and the Builder tab home under the base, Reference to the root, Campaigns to Your Campaigns', () => {
    const doc = bar()
    expect(doc.querySelector('.su-union-bar__brand')?.getAttribute('href')).toBe('/')
    // Vite puts the base in front of it.
    expect(doc.querySelector('.su-union-bar__mark')?.getAttribute('src')).toBe(
      '/logos/su-cargo-dark.svg'
    )
    const tabs = Array.from(doc.querySelectorAll('.su-union-bar__switch .su-union-bar__tab'))
    expect(tabs.map(tab => [tab.textContent, tab.getAttribute('href')])).toEqual([
      ['Reference', '/reference/'],
      ['Builder', '/build/'],
      ['Campaigns', '/campaigns/']
    ])
    expect(tabs.map(tab => tab.getAttribute('data-tool'))).toEqual(['reference', 'build', 'play'])
    expect(tabs[1]?.getAttribute('aria-current')).toBe('true')
  })

  test('carries no second nav: each tab is a place', () => {
    expect(bar().querySelector('.su-union-bar__nav')).toBeNull()
  })

  test('is served on the Builder’s front door, its tab current', () => {
    const doc = bar()
    expect(doc.querySelector('.su-union-bar')?.getAttribute('data-mode')).toBe('build')
    expect(
      Array.from(doc.querySelectorAll('[aria-current]')).map(el => [
        el.textContent,
        el.getAttribute('aria-current')
      ])
    ).toEqual([['Builder', 'true']])
  })

  test('carries every slot, empty, Buy the game right after the areas and How to use at the right', () => {
    const doc = bar()
    for (const name of UNION_SLOTS) {
      expect(doc.querySelector(slotSelector(name))?.innerHTML).toBe('')
    }
    const nav = doc.querySelector('.su-union-bar__switch')
    expect(nav?.lastElementChild?.className).toContain('su-union-bar__buy')
    const end = doc.querySelector('.su-union-bar__end')
    const [howTo, ...boxes] = Array.from(end?.children ?? [])
    expect([howTo?.textContent, howTo?.getAttribute('href')]).toEqual([
      'How to use',
      '/how-to-use/'
    ])
    expect(boxes.map(el => el.className || el.getAttribute('data-union-slot'))).toEqual([
      'su-union-bar__search',
      'su-union-bar__theme',
      'su-union-bar__actions'
    ])
    expect(end?.querySelector('.su-union-bar__search > [data-union-slot="search"]')).not.toBeNull()
    expect(
      end?.querySelector('.su-union-bar__actions > [data-union-slot="actions"]')
    ).not.toBeNull()
  })
})

/** What a bar says about where you are: its mode, and each "here" in it. */
function hereIn(html: string) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  return {
    mode: doc.querySelector('.su-union-bar')?.getAttribute('data-mode'),
    current: Array.from(doc.querySelectorAll('[aria-current]')).map(
      el => `${el.textContent}=${el.getAttribute('aria-current')}`
    )
  }
}

/**
 * One shell answers every route, so whoever serves it marks it for the route
 * (`markUnionRoute`): the right mode, tab and nav item from the first paint.
 */
describe('the shell’s Union bar, marked for its route', () => {
  test('on Your Campaigns: the Campaigns tab', () => {
    expect(hereIn(markUnionRoute(renderUnionBar(), '/campaigns/'))).toEqual({
      mode: 'play',
      current: ['Campaigns=true']
    })
  })

  test('on the Builder’s pages: its tab', () => {
    expect(hereIn(markUnionRoute(renderUnionBar(), '/patterns/'))).toEqual({
      mode: 'build',
      current: ['Builder=true']
    })
    expect(hereIn(markUnionRoute(renderUnionBar(), '/starter/pilot/x'))).toEqual({
      mode: 'build',
      current: ['Builder=true']
    })
    expect(hereIn(markUnionRoute(renderUnionBar(), '/account'))).toEqual({
      mode: 'build',
      current: ['Builder=true']
    })
  })

  test('on a builder: its mark, so a phone’s first paint leaves out the Search row', () => {
    const bar = (route: string) => markUnionRoute(renderUnionBar(), route)
    for (const route of ['/pilots/new', '/crawlers/new/', '/starter', '/npcs/n1/design']) {
      expect(bar(route)).toContain('data-builder=""')
    }
    for (const route of ['/', '/pilots/p1', '/starter/pilot/x', '/npcs/n1']) {
      expect(bar(route)).not.toContain('data-builder')
    }
  })

  test('says what the bar rendered for that route says, on every kind of route', () => {
    for (const route of [
      '/',
      '/patterns/',
      '/starter/',
      '/pilots/new',
      '/campaigns/',
      '/campaigns/g1',
      '/invite/t1'
    ]) {
      expect(hereIn(markUnionRoute(renderUnionBar(), route))).toEqual(
        hereIn(renderUnionBar(unionHere(route)))
      )
    }
  })

  test('marks the whole shell the same way, leaving the rest of it alone', () => {
    const shell = renderShell()
    const marked = markUnionRoute(shell, '/campaigns/')
    expect(hereIn(marked).mode).toBe('play')
    expect(markUnionRoute(marked, '/')).toBe(shell)
  })
  // MD3-17: the Games page loaded under the Builder's tab title.
  test('titles the shell for the Campaigns on a Campaigns route, and leaves the rest', () => {
    const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1]
    const shell = renderShell()
    expect(titleOf(markUnionRoute(shell, '/campaigns/'))).toBe('Campaigns · SalvageUnion.io')
    expect(titleOf(markUnionRoute(shell, '/campaigns/g1/prep'))).toBe('Campaigns · SalvageUnion.io')
    expect(titleOf(markUnionRoute(shell, '/'))).toBe(titleOf(shell))
    expect(titleOf(markUnionRoute(shell, '/pilots/p1'))).toBe('Builder · SalvageUnion.io')
    // Its link preview says the same, at the Campaigns' address.
    const games = markUnionRoute(shell, '/campaigns/')
    expect(games).toContain('property="og:title" content="Campaigns · SalvageUnion.io"')
    expect(games).toMatch(/property="og:url" content="[^"]*\/campaigns\/"/)
    expect(games).not.toContain('content="Builder ·')
    // A shell built with a page's own title keeps it.
    const starter = shell.replace(/<title>[^<]*<\/title>/, '<title>Starter Set</title>')
    expect(titleOf(markUnionRoute(starter, '/campaigns/'))).toBe('Starter Set')
  })
})

/** The build stands a picture of each control in its slot (`astro/build/barHolds.tsx`). */
describe('what stands in the slots until the app fills them', () => {
  test('is out of reach, and in a box the app takes away', () => {
    const html = renderUnionBar('build', { actions: 'Sign in' })
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
    const slot = doc.querySelector(slotSelector('actions'))
    const [hold, ...rest] = Array.from(slot?.children ?? [])
    expect(rest).toEqual([])
    expect(hold?.hasAttribute(SLOT_HOLD_ATTRIBUTE)).toBe(true)
    expect(hold?.hasAttribute('inert')).toBe(true)
    expect(hold?.textContent).toBe('Sign in')
    expect(doc.querySelector(slotSelector('search'))?.innerHTML).toBe('')
  })
})
