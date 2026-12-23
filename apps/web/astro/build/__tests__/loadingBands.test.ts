import { describe, expect, test } from 'bun:test'
import { SIGNED_OUT_VIEW_ATTRIBUTE } from '../../../src/build/account/signedOutView.model'
import { loadingBandAt } from '../../../src/components/shared/loadingBand.model'
import { LOADING_BAND_SCRIPT, loadingBandsMarkup } from '../loadingBands'

/** The shell's root once its script has run for a document at `pathname`. */
function shellAt(pathname: string, signedOutView = false): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = `<div id="main-content"></div>${loadingBandsMarkup()}`
  const page = {
    documentElement: {
      hasAttribute: (name: string) => signedOutView && name === SIGNED_OUT_VIEW_ATTRIBUTE
    },
    querySelector: (selector: string) => root.querySelector(selector),
    getElementById: (id: string) => root.querySelector(`#${id}`),
    // The document is parsed by the time the listener is told.
    addEventListener: (_event: string, parsed: () => void) => parsed()
  }
  new Function('document', 'location', LOADING_BAND_SCRIPT)(page, { pathname })
  return root
}

/** The name of the band the shell's script draws for a document at `pathname`. */
function scriptDraws(pathname: string, signedOutView = false): string | null {
  const root = shellAt(pathname, signedOutView)
  const drawn = root.querySelectorAll('#main-content > main')
  expect(drawn.length).toBeLessThan(2)
  const band = drawn[0]?.querySelector('.su-chapter-band')
  if (!band) return null
  const key = band.getAttribute('data-band')
  const template = [...root.querySelectorAll('template')].find(
    t => t.content.querySelector('.su-chapter-band')?.getAttribute('data-band') === key
  )
  return template?.getAttribute('data-loading-band') ?? null
}

const PAGES = [
  ['/', null],
  ['/build', 'build-true'],
  ['/build/', 'build-true'],
  ['/build/starter', 'build-true'],
  ['/build/pilots/a1', 'pilot-true'],
  ['/build/pilots/new', 'pilot-false'],
  ['/build/pilots/a1/companions/b2', null],
  ['/build/pilots/a1/play', null],
  ['/build/mechs/a1/', 'mech-true'],
  ['/build/patterns', 'mech-false'],
  ['/build/p/pilot/a1', 'pilot-false'],
  ['/build/p/mech/a1', 'mech-false'],
  ['/build/p/pattern/a1', 'mech-false'],
  ['/build/p/crawler/a1', 'crawler-false'],
  ['/build/crawlers/a1', 'crawler-true'],
  ['/build/starter/crawler/a1', 'crawler-true'],
  ['/build/npcs/new', null],
  ['/build/npcs/a1/design', 'adversary-false'],
  ['/build/npcs/a1', 'adversary-true'],
  ['/build/p/npc/a1', 'adversary-false'],
  ['/campaigns/', 'play-false'],
  ['/campaigns/a1', 'play-true'],
  ['/campaigns/invite/t0', 'play-false'],
  ['/campaigns/a1/mediate', null],
  ['/campaigns-elsewhere', null],
  ['/build/settings', null],
  ['/account/', null]
] as const

describe('the band a loading page wears', () => {
  for (const [path, name] of PAGES) {
    test(`${path} wears ${name ?? 'none'}, in the shell and in the app`, () => {
      const band = loadingBandAt(path)
      expect(band && `${band.tone}-${band.acts}`).toBe(name)
      expect(scriptDraws(path)).toBe(name)
    })
  }

  test('a document that opens on a signed-out view draws none over it', () => {
    expect(scriptDraws('/build/', true)).toBeNull()
  })

  test('a page with no band says it is busy, and a signed-out view does not', () => {
    const busy = (root: HTMLElement) => root.querySelector('#main-content[aria-busy="true"]')
    expect(busy(shellAt('/build/pilots/a1/play'))).not.toBeNull()
    expect(busy(shellAt('/build/', true))).toBeNull()
  })

  test('no two templates are the same band, and none names a heading', () => {
    const markup = loadingBandsMarkup()
    const names = [...markup.matchAll(/data-loading-band="([^"]*)"/g)].map(m => m[1])
    expect(new Set(names).size).toBe(names.length)
    expect(markup).not.toContain('<h1')
  })
})
