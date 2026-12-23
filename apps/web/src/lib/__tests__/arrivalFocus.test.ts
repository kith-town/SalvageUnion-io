/** After a create, the new page's heading takes focus (r6 F7). */

import { afterEach, describe, expect, test } from 'bun:test'
import { announceArrivals, focusHeadingOnArrival } from '../arrivalFocus'

/** A scheduler the test runs by hand: no real frames are waited on. */
function frames() {
  const queue: (() => void)[] = []
  return {
    schedule: (run: () => void) => void queue.push(run),
    step: () => queue.shift()?.(),
    pending: () => queue.length
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('focusHeadingOnArrival', () => {
  test("waits for the address to change, then focuses the new page's h1", () => {
    let path = '/pilots/new'
    document.body.innerHTML =
      '<main><div class="su-wiz-shell"><h1 tabindex="-1">Step 3 of 4 · Who</h1></div></main>'
    const f = frames()
    focusHeadingOnArrival({ schedule: f.schedule, path: () => path })
    f.step()
    // Still on the wizard: its step heading is never the one.
    expect(document.activeElement).toBe(document.body)
    path = '/pilots/abc'
    document.body.innerHTML = '<main><h1>GHOST · Mara Voss</h1></main>'
    f.step()
    const h1 = document.querySelector('h1')
    expect(document.activeElement).toBe(h1)
    expect(h1?.getAttribute('tabindex')).toBe('-1')
    expect(f.pending()).toBe(0)
  })

  test('gives up when no heading arrives', () => {
    const f = frames()
    focusHeadingOnArrival({ schedule: f.schedule, path: () => '/mechs/new' })
    for (let i = 0; i < 200 && f.pending() > 0; i++) f.step()
    expect(f.pending()).toBe(0)
    expect(document.activeElement).toBe(document.body)
  })
})

/** A router that the test drives by hand. */
function fakeRouter() {
  const listeners = new Map<string, (event: never) => void>()
  return {
    subscribe: (event: string, listener: (event: never) => void) => {
      listeners.set(event, listener)
      return () => listeners.delete(event)
    },
    navigate: (pathChanged = true) => listeners.get('onBeforeNavigate')?.({ pathChanged } as never),
    resolve: (event: {
      fromLocation?: { pathname: string }
      toLocation?: { pathname: string }
      pathChanged: boolean
    }) => listeners.get('onResolved')?.({ toLocation: { pathname: '/ghost' }, ...event } as never)
  }
}

const announced = () => document.getElementById('su-route-announcer')?.textContent ?? null

describe('announceArrivals', () => {
  afterEach(() => {
    document.title = ''
  })

  test('a new path says the new title and focuses its heading, once it has drawn', () => {
    const router = fakeRouter()
    const f = frames()
    const stop = announceArrivals(router, { schedule: f.schedule })
    document.body.innerHTML = '<main><h1>Training Bay</h1></main>'
    router.navigate()
    router.resolve({ fromLocation: { pathname: '/' }, pathChanged: true })
    // The old page is still drawn: nothing yet.
    f.step()
    expect(announced()).toBeNull()
    document.body.innerHTML = '<main><h1>Ghost</h1></main>'
    document.title = 'Ghost · SalvageUnion.io'
    f.step()
    expect(announced()).toBe('Ghost · SalvageUnion.io')
    expect(document.activeElement).toBe(document.querySelector('h1'))
    stop()
  })

  test('the first load, its address losing a slash, and a change of the query alone move nothing', () => {
    const router = fakeRouter()
    const f = frames()
    const stop = announceArrivals(router, { schedule: f.schedule })
    document.body.innerHTML = '<main><h1>Training Bay</h1></main>'
    router.resolve({ pathChanged: true })
    router.resolve({ fromLocation: { pathname: '/' }, pathChanged: false })
    // Opened at `/campaigns/?q`: the router drops the slash from the address.
    router.resolve({
      fromLocation: { pathname: '/campaigns/' },
      toLocation: { pathname: '/campaigns' },
      pathChanged: true
    })
    expect(f.pending()).toBe(0)
    expect(document.activeElement).toBe(document.body)
    stop()
  })

  test('focus the new page placed on purpose stays where it is', () => {
    const router = fakeRouter()
    const f = frames()
    const stop = announceArrivals(router, { schedule: f.schedule })
    router.navigate()
    document.body.innerHTML = '<main><h1>Ghost</h1><input aria-label="Name" /></main>'
    const input = document.querySelector('input') as HTMLInputElement
    input.focus()
    router.resolve({ fromLocation: { pathname: '/' }, pathChanged: true })
    f.step()
    expect(document.activeElement).toBe(input)
    stop()
  })
})
