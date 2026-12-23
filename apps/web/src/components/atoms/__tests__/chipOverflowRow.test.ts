import { expect, test } from 'bun:test'
import { writeOverflowRow } from '../chipOverflowRow'

test('a kit button copied before its attributes land is still a native one', () => {
  // As React leaves one: its settings are properties, not yet attributes.
  const item = Object.assign(document.createElement('st-button'), {
    native: true,
    variant: 'primary',
    size: 'sm'
  })
  item.append(document.createElement('button'))
  for (const name of ['native', 'variant', 'size']) item.removeAttribute(name)
  const row = document.createElement('div')
  writeOverflowRow(row, [item])
  const copy = row.querySelector('st-button')
  expect(copy?.hasAttribute('native')).toBe(true)
  expect(copy?.getAttribute('variant')).toBe('primary')
  expect(copy?.getAttribute('size')).toBe('sm')
})
