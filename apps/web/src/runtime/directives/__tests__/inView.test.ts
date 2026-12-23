/**
 * `client:inView`: an entity's card draws no box of its own on a wide screen
 * (`display: contents`), so what is watched is the first boxes inside it, and
 * the island mounts once, when one is seen.
 */
import { afterEach, expect, test } from 'bun:test'
import inView from '../inView'

let seen: (() => void) | undefined
const watched: Element[] = []

class Observer {
  constructor(callback: IntersectionObserverCallback) {
    seen = () =>
      callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      )
  }
  observe(el: Element) {
    watched.push(el)
  }
  disconnect() {
    watched.length = 0
  }
}

const realObserver = globalThis.IntersectionObserver

afterEach(() => {
  globalThis.IntersectionObserver = realObserver
  watched.length = 0
  document.body.replaceChildren()
})

/** An island whose load is counted. */
function start(): { loads: number } {
  const count = { loads: 0 }
  const load = async () => {
    count.loads += 1
    return async () => {}
  }
  inView(load, { name: 'inView', value: '' }, document.querySelector('astro-island') as HTMLElement)
  return count
}

test('watches the first boxes under wrappers that draw none, and mounts when one is seen', () => {
  globalThis.IntersectionObserver = Observer as unknown as typeof IntersectionObserver
  document.body.innerHTML = `<astro-island><div style="display: contents"><div style="display: contents">
    <nav style="display: none"></nav><div id="side"></div><div id="main"><p></p></div>
  </div></div></astro-island>`
  const count = start()
  expect(watched.map(el => el.id)).toEqual(['side', 'main'])
  expect(count.loads).toBe(0)
  seen?.()
  expect(count.loads).toBe(1)
})

test('finds the boxes again when the window changes, until it mounts', () => {
  globalThis.IntersectionObserver = Observer as unknown as typeof IntersectionObserver
  document.body.innerHTML = `<astro-island><div id="wrap"><div id="card"></div></div></astro-island>`
  const count = start()
  expect(watched.map(el => el.id)).toEqual(['wrap'])
  document.getElementById('wrap')?.style.setProperty('display', 'contents')
  window.dispatchEvent(new Event('resize'))
  expect(watched.map(el => el.id)).toEqual(['card'])
  seen?.()
  window.dispatchEvent(new Event('resize'))
  expect(watched).toEqual([])
  expect(count.loads).toBe(1)
})

test('mounts at once where nothing in it draws a box', () => {
  globalThis.IntersectionObserver = Observer as unknown as typeof IntersectionObserver
  document.body.innerHTML = '<astro-island><div style="display: contents"></div></astro-island>'
  expect(start().loads).toBe(1)
})
