import { describe, expect, test } from 'bun:test'
import { listingAddress, watchListingCrumb } from '../listingCrumb'

const at = (path: string) => `https://salvageunion.io${path}`

describe('listingAddress', () => {
  test('a reader who came from the filtered list goes back to it as they left it', () => {
    expect(listingAddress(at('/systems/'), at('/systems/?tl=2'))).toBe(at('/systems/?tl=2'))
  })

  test('the list’s own note of how it was left comes before a page fetched ahead', () => {
    const from = at('/systems/?tl=2')
    expect(listingAddress(at('/systems/'), from, at('/systems/?tl=3'))).toBe(at('/systems/?tl=3'))
    expect(listingAddress(at('/systems/'), from, at('/systems/'))).toBeNull()
    expect(listingAddress(at('/systems/'), from, at('/modules/?tl=3'))).toBe(from)
    // Back from a further entry: the note is that entry's, this page's own memory the list's.
    expect(listingAddress(at('/systems/'), from, at('/systems/y/'), at('/systems/?tl=3'))).toBe(
      at('/systems/?tl=3')
    )
  })

  test('any other way here leaves the link alone', () => {
    expect(listingAddress(at('/systems/'), at('/systems/'))).toBeNull()
    expect(listingAddress(at('/systems/'), at('/modules/?tl=2'))).toBeNull()
    expect(listingAddress(at('/systems/'), 'https://example.com/systems/?tl=2')).toBeNull()
    expect(listingAddress(at('/systems/'), '')).toBeNull()
  })
})

describe('watchListingCrumb', () => {
  test('a link pressed again, its list cleared since, goes to the plain list', () => {
    window.location.href = 'http://localhost/systems/x/'
    document.body.innerHTML = '<a class="su-crumbs__link" href="/systems/">Systems</a>'
    const link = document.querySelector('a') as HTMLAnchorElement
    link.addEventListener('click', event => event.preventDefault())
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'http://localhost/systems/?tl=2'
    })
    try {
      watchListingCrumb()
      link.click()
      expect(link.href).toBe('http://localhost/systems/?tl=2')
      sessionStorage.setItem('su-page-left', 'http://localhost/systems/')
      link.click()
      expect(link.href).toBe('http://localhost/systems/')
    } finally {
      Reflect.deleteProperty(document, 'referrer')
      sessionStorage.removeItem('su-page-left')
      document.body.innerHTML = ''
      window.location.href = 'http://localhost/'
    }
  })

  test('the list filtered again since, then Forward: the newer filters are kept', () => {
    window.location.href = 'http://localhost/systems/x/'
    document.body.innerHTML = '<a class="su-crumbs__link" href="/systems/">Systems</a>'
    const link = document.querySelector('a') as HTMLAnchorElement
    link.addEventListener('click', event => event.preventDefault())
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'http://localhost/systems/?tl=2'
    })
    try {
      watchListingCrumb()
      window.history.replaceState({ 'su-page-left': 'http://localhost/systems/?tl=2' }, '')
      sessionStorage.setItem('su-page-left', 'http://localhost/systems/?tl=3')
      window.dispatchEvent(new Event('pagehide'))
      // A further entry, and Back.
      sessionStorage.setItem('su-page-left', 'http://localhost/systems/y/')
      link.click()
      expect(link.href).toBe('http://localhost/systems/?tl=3')
    } finally {
      Reflect.deleteProperty(document, 'referrer')
      sessionStorage.removeItem('su-page-left')
      window.history.replaceState(null, '')
      document.body.innerHTML = ''
      window.location.href = 'http://localhost/'
    }
  })
})
