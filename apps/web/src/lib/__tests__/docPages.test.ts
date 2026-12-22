import { describe, expect, test } from 'bun:test'
import { DOC_PAGES, SITE_LINKS, siteLinkAt } from '../docPages'

describe('the site’s own pages', () => {
  test('are listed in one order, the policy last', () => {
    expect(SITE_LINKS.map(link => link.label)).toEqual([
      'How to use',
      'About',
      'What’s new',
      'Discord',
      'API',
      'Suggest or report',
      'Privacy'
    ])
  })

  test('are root-relative and end in a slash, as their canonicals do', () => {
    for (const link of SITE_LINKS) expect(link.href).toMatch(/^\/[a-z/-]+\/$/)
  })

  test('name the page a path is on, the deepest where two nest', () => {
    expect(siteLinkAt('/bot/')).toBe(DOC_PAGES.discord)
    expect(siteLinkAt('/bot/terms/')).toBe(DOC_PAGES.discord)
    expect(siteLinkAt('/bot/privacy/')).toBe(DOC_PAGES.discord)
    expect(siteLinkAt('/how-to-use/the-stop-sign/')).toBe(DOC_PAGES.howToUse)
    expect(siteLinkAt('/privacy/')).toBe(DOC_PAGES.privacy)
    expect(siteLinkAt('/about')).toBe(DOC_PAGES.about)
    expect(siteLinkAt('/chassis/mule/')).toBeUndefined()
  })
})
