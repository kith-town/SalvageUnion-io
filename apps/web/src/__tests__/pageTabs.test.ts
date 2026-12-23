import { afterEach, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** `public/page-tabs.js`, as an entity page loads it. */
const SCRIPT = readFileSync(join(import.meta.dir, '../../public/page-tabs.js'), 'utf8')

beforeEach(() => {
  document.body.innerHTML =
    '<div class="su-halves"><a class="su-page-tab" href="#patterns" aria-current="true"></a><a class="su-page-tab" href="#homebrew"></a></div>'
})

afterEach(() => {
  document.body.innerHTML = ''
  window.location.hash = ''
})

const run = () => new Function(SCRIPT)()
const open = () =>
  [...document.querySelectorAll('[aria-current]')].map(tab => tab.getAttribute('href'))
const part = () => document.querySelector('.su-halves')?.getAttribute('data-part')

test('the part the address names is open, else the first', () => {
  run()
  expect([part(), open()]).toEqual(['patterns', ['#patterns']])
  window.location.hash = '#homebrew'
  run()
  expect([part(), open()]).toEqual(['homebrew', ['#homebrew']])
})

test('a press opens its part and names it in the address; another link leaves it open', () => {
  run()
  document.querySelector<HTMLElement>('[href="#homebrew"]')?.click()
  expect([part(), open()]).toEqual(['homebrew', ['#homebrew']])
  expect(window.location.hash).toBe('#homebrew')

  window.location.hash = '#main-content'
  window.dispatchEvent(new Event('popstate'))
  expect(part()).toBe('homebrew')
})
