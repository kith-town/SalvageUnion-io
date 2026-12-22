import { expect, test } from 'bun:test'
import { focusActionRow } from '../focusActionRow.model'

function row(use: string): HTMLElement {
  document.body.innerHTML = `<ul><li><a href="/chassis/mule/">Mule</a>${use}</li></ul>`
  return document.querySelector('li') as HTMLElement
}

test('the keyboard goes back to Use, or to the name where the last AP is spent', () => {
  focusActionRow(row('<button class="su-play-act__use">Use</button>'))
  expect(document.activeElement?.textContent).toBe('Use')
  focusActionRow(row('<button class="su-play-act__use" disabled>Use</button>'))
  expect(document.activeElement?.textContent).toBe('Mule')
  focusActionRow(null)
  document.body.innerHTML = ''
})
