import { afterEach, expect, test } from 'bun:test'
import { THEME_KEY } from '../../lib/themeKey'
import { THEME_SCRIPT } from '../../lib/themeScript'
import { themeKit } from '../themeKit'

const root = document.documentElement

afterEach(() => {
  localStorage.removeItem(THEME_KEY)
  root.removeAttribute('data-theme')
  document.body.replaceChildren()
})

test('the head script sets the look the reader chose', () => {
  localStorage.setItem(THEME_KEY, 'dark')
  new Function(THEME_SCRIPT)()
  expect(root.dataset.theme).toBe('dark')
})

test('a page kept for Back takes the look chosen since', async () => {
  localStorage.setItem(THEME_KEY, 'light')
  await themeKit()
  const button = document.createElement('st-theme-toggle')
  button.setAttribute('storage-key', THEME_KEY)
  document.body.append(button)
  expect(root.dataset.theme).toBe('light')
  localStorage.setItem(THEME_KEY, 'dark')
  const back = new Event('pageshow')
  Object.defineProperty(back, 'persisted', { value: true })
  window.dispatchEvent(back)
  expect(root.dataset.theme).toBe('dark')
})
