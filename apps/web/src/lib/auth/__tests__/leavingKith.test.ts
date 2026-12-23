import { afterEach, describe, expect, test } from 'bun:test'
import { leavingKith } from '../leavingKith'

const realFetch = globalThis.fetch
const realWindow = globalThis.window
const realDocument = globalThis.document
afterEach(() => {
  globalThis.fetch = realFetch
  globalThis.window = realWindow
  globalThis.document = realDocument
})

/** A page at `href`, and where it was sent; it goes as soon as it is told to. */
function at(href: string): string[] {
  const went: string[] = []
  const page = new EventTarget()
  const go = (how: string) => (to: string) => {
    went.push(`${how} ${to}`)
    setTimeout(() => page.dispatchEvent(new Event('pagehide')))
  }
  Object.assign(page, {
    location: {
      hostname: new URL(href).hostname,
      assign: go('assign'),
      replace: go('replace')
    },
    stop: () => undefined
  })
  globalThis.window = page as unknown as typeof globalThis.window
  globalThis.document = { body: { children: [] } } as unknown as Document
  return went
}

describe('signing out of Kith.town too', () => {
  test('goes to Kith.town, which sends the browser back to the page named', async () => {
    const went = at('https://salvageunion.io/build/account')
    globalThis.fetch = (async () => new Response()) as unknown as typeof fetch
    expect(await leavingKith()?.('/chassis/mule/')).toBe('left')
    expect(went).toHaveLength(1)
    const [how, href = ''] = (went[0] ?? '').split(' ')
    expect(how).toBe('assign')
    const to = new URL(href)
    expect(to.origin).toBe('https://kith.town')
    expect(to.searchParams.get('to')).toBe('/chassis/mule/')
    expect(to.searchParams.get('for')).toBe('salvageunion')
  })

  test('takes the place in the history of a page only passed through', async () => {
    const went = at('https://salvageunion.io/build/sign-out')
    globalThis.fetch = (async () => new Response()) as unknown as typeof fetch
    expect(await leavingKith()?.('/', { replace: true })).toBe('left')
    expect(went[0]).toStartWith('replace https://kith.town/')
  })

  test.each([
    ['does not answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['answers with an error', async () => new Response('', { status: 503 })]
  ])('stays, and says so, when Kith.town %s', async (_, answer) => {
    const went = at('https://salvageunion.io/build/account')
    globalThis.fetch = answer as unknown as typeof fetch
    expect(await leavingKith()?.('/')).toBe('away')
    expect(went).toEqual([])
  })

  test('has nothing to end on a local build, or in the Discord Activity’s frame', () => {
    at('http://localhost:4321/build')
    expect(leavingKith()).toBeNull()
    at('https://1442878052823470172.discordsays.com/build')
    expect(leavingKith()).toBeNull()
  })
})
