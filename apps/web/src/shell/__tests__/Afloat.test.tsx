/** What floats over a page hangs from the strip over the footer, where the page has one. */

import { expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { Afloat, AfloatStrip } from '../Afloat'

test('it hangs from the strip, not from where it is written', () => {
  render(
    <>
      <main>
        <Afloat>
          <button type="button">Roll</button>
        </Afloat>
      </main>
      <AfloatStrip />
    </>
  )
  const roll = screen.getByRole('button', { name: 'Roll' })
  expect(roll.closest('main')).toBeNull()
  expect(roll.closest('.su-afloat')).not.toBeNull()
})

test('with no strip in the page it stands where it is written', () => {
  render(
    <main>
      <Afloat>
        <button type="button">Roll</button>
      </Afloat>
    </main>
  )
  expect(screen.getByRole('button', { name: 'Roll' }).closest('main')).not.toBeNull()
})
