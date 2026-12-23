import { afterEach, expect, test } from 'bun:test'
import { showShelfRow } from '../shelfRow.model'

afterEach(() => {
  document.body.innerHTML = ''
})

test('a pilot’s copy brings its card into view, not the side’s link to it', () => {
  document.body.innerHTML =
    '<aside><a href="/build/pilots/p1">Ash</a></aside><ul class="su-pilot-cards"><li><a href="/build/pilots/p1">Ash</a></li></ul>'
  const shown: Element[] = []
  const card = document.querySelector('li')
  if (card) card.scrollIntoView = () => shown.push(card)
  showShelfRow('pilot', 'p1', run => run())
  expect(shown).toHaveLength(1)
})
