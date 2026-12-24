import { afterEach, expect, test } from 'bun:test'
import { openSearchSheet } from '../searchSheet'

afterEach(() => {
  document.body.innerHTML = ''
})

const bar = (expanded: string) => {
  document.body.innerHTML = `<button class="su-mobile-search__trigger" aria-expanded="${expanded}">Search</button>`
  const presses: string[] = []
  const button = document.querySelector('button') as HTMLButtonElement
  for (const type of ['pointerdown', 'click'])
    button.addEventListener(type, () => presses.push(type))
  return presses
}

test('presses the bar’s search button, waking its island first', () => {
  const presses = bar('false')
  expect(openSearchSheet()).toBe(true)
  expect(presses).toEqual(['pointerdown', 'click'])
})

test('an open sheet is left open', () => {
  const presses = bar('true')
  expect(openSearchSheet()).toBe(true)
  expect(presses).toEqual([])
})

test('a page without the button says so', () => {
  expect(openSearchSheet()).toBe(false)
})
